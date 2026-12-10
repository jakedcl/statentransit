import { expect, test, type Page } from "@playwright/test";
import type { GeocodeResult, TripPlanOption } from "../../client/lib/types";

const flatiron = { latitude: 40.741, longitude: -73.9897 };
const destination = {
  label: "College of Staten Island",
  lat: 40.6025,
  lon: -74.1484,
};

async function mockLocatedStart(page: Page) {
  await page.route("**/api/routes/nearby?*", (route) =>
    route.fulfill({ json: { placeLabel: "Flatiron", results: [] } }),
  );
  await page.route("**/api/geocode/stops?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
}

test.use({ geolocation: flatiron, permissions: ["geolocation"] });

test("From keeps focus while typing, and Locate refills it and focuses To", async ({
  page,
}) => {
  await mockLocatedStart(page);
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [] } }),
  );
  await page.goto("/plan");
  const from = page.getByLabel("From", { exact: true });
  const to = page.getByLabel("To", { exact: true });
  await expect(to).toBeFocused();
  await from.fill("");
  await from.pressSequentially("Flatiron", { delay: 60 });
  await expect(from).toBeFocused();
  await expect(from).toHaveValue("Flatiron");
  await expect(to).toHaveValue("");
  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(from).toHaveValue("Flatiron", { timeout: 15_000 });
  await expect(to).toBeFocused();
});

test("From is empty and focused when location is denied", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, error) =>
      error?.({
        code: 1,
        message: "Permission denied",
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
  });
  await page.goto("/plan");
  const from = page.getByLabel("From", { exact: true });
  await expect(from).toBeFocused();
  await expect(from).toHaveValue("");
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`only the current typed query can show suggestions at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockLocatedStart(page);
    const oldQuery = Promise.withResolvers<void>();
    const releaseOld = Promise.withResolvers<void>();
    const queries: string[] = [];
    await page.route("**/api/geocode?*", async (route) => {
      const query = new URL(route.request().url()).searchParams.get("q")!;
      queries.push(query);
      let results: GeocodeResult[] = [destination];
      if (query === "Old") {
        oldQuery.resolve();
        await releaseOld.promise;
        results = [{ ...destination, label: "Stale suggestion" }];
      }
      await route.fulfill({ json: { results } });
    });
    await page.route("**/api/trip/plan?*", (route) =>
      route.fulfill({ json: { options: [], limits: {} } }),
    );
    await page.goto("/plan");
    const to = page.getByLabel("To", { exact: true });
    await expect(to).toBeFocused();
    await to.fill("Old");
    await oldQuery.promise;
    await to.fill("College");
    const current = page.getByRole("option", { name: /College of Staten Island/i });
    await expect(current).toBeVisible();
    const oldResponse = page.waitForResponse(
      (response) => new URL(response.url()).searchParams.get("q") === "Old",
    );
    releaseOld.resolve();
    await oldResponse;
    await current.click();
    await expect(page.getByText("No direct SIM for this trip.")).toBeVisible();
    await page.waitForTimeout(2_000);
    await expect(page.locator(".plan-suggestion")).toHaveCount(0);
    expect(queries).toEqual(["Old", "College"]);
    await to.fill("Campus");
    await expect(current).toBeVisible();
  });
}

test("swapping while planning shows only the result for the swapped trip", async ({
  page,
}) => {
  await mockLocatedStart(page);
  await page.route("**/api/geocode?*", (route) =>
    route.fulfill({ json: { results: [destination] } }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  const firstRequest = Promise.withResolvers<void>();
  const releaseFirst = Promise.withResolvers<void>();
  const requests: Array<[number, number]> = [];
  await page.route("**/api/trip/plan?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const fromLat = Number(params.get("startLat"));
    const toLat = Number(params.get("endLat"));
    requests.push([fromLat, toLat]);
    const swapped = fromLat === destination.lat;
    if (!swapped) {
      firstRequest.resolve();
      await releaseFirst.promise;
    }
    const result: TripPlanOption = {
      routeShortName: swapped ? "SIM33C" : "SIM31",
      directionId: 0,
      patternId: "test",
      boardStopId: "1",
      boardStopName: "Boarding stop",
      alightStopId: "2",
      alightStopName: "Alighting stop",
      walkToMinutes: 4,
      walkFromMinutes: 8,
      rideMinutesEstimate: 50,
      waitMinutes: null,
      totalMinutesEstimate: 62,
      nextArrivals: [],
      boardLat: fromLat,
      boardLon: Number(params.get("startLon")),
      alightLat: toLat,
      alightLon: Number(params.get("endLon")),
      pathCoords: [],
      pathStopIds: [],
    };
    await route.fulfill({ json: { options: [result], limits: {} } });
  });
  await page.goto("/plan");
  const to = page.getByLabel("To", { exact: true });
  await expect(to).toBeFocused();
  await to.fill("College");
  await expect(page.getByRole("option", { name: /College of Staten Island/i })).toBeVisible();
  await to.press("Enter");
  await firstRequest.promise;
  await page.getByRole("button", { name: "Swap start and destination" }).click();
  const card = page.locator(".plan-result");
  await expect(card).toContainText("SIM33C");
  const firstResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).searchParams.get("startLat") === String(flatiron.latitude),
  );
  releaseFirst.resolve();
  await (await firstResponse).finished();
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect(card).toContainText("SIM33C");
  expect(requests).toEqual([
    [flatiron.latitude, destination.lat],
    [destination.lat, flatiron.latitude],
  ]);
});
