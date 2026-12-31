import { expect, test, type Page } from "@playwright/test";
import type { GeocodeResult } from "../../client/lib/types";
import { mockPlanner } from "./helpers/mock-planner";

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
    await mockPlanner(page);
    await page.clock.setFixedTime(new Date("2027-01-05T11:55:00.000Z"));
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
    route.fulfill({
      json: { results: [{ label: "W 42 St / 8 Av", lat: 40.757575, lon: -73.990464 }] },
    }),
  );
  await page.route("**/api/routes/*/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [] } }),
  );
  await page.clock.setFixedTime(new Date("2027-01-05T11:55:00.000Z"));
  await page.context().setGeolocation({ latitude: 40.560594, longitude: -74.171242 });
  const firstRequest = Promise.withResolvers<void>();
  const releaseFirst = Promise.withResolvers<void>();
  let scheduleHits = 0;
  await mockPlanner(page);
  await page.unroute("**/data/transit-net.json");
  await page.route("**/data/transit-net.json", async (route) => {
    scheduleHits += 1;
    if (scheduleHits === 1) {
      firstRequest.resolve();
      await releaseFirst.promise;
    }
    const { PLANNER_FIXTURE_POINTER } = await import("./helpers/mock-planner");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PLANNER_FIXTURE_POINTER),
    });
  });
  await page.goto("/plan");
  const to = page.getByLabel("To", { exact: true });
  await expect(to).toBeFocused();
  await to.fill("Midtown");
  await expect(page.getByRole("option", { name: /W 42 St/i })).toBeVisible();
  await to.press("Enter");
  await firstRequest.promise;
  await page.getByRole("button", { name: "Swap start and destination" }).click();
  releaseFirst.resolve();
  await expect(page.getByText("No direct SIM for this trip.")).toBeVisible();
  await expect(page.locator("article.plan-result")).toHaveCount(0);
});
