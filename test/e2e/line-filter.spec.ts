import { expect, test, type Page } from "@playwright/test";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const NOW = () => new Date().toISOString();

function arrival(route: string, minutes: number, stopId: string) {
  const at = new Date(Date.now() + minutes * 60_000).toISOString();
  return {
    lineRef: `MTA NYCT_${route}`,
    routeShortName: route,
    directionId: 0,
    destinationName: "Manhattan",
    expectedArrivalTime: at,
    aimedArrivalTime: at,
    minutesAway: minutes,
    distanceFromStopMeters: 900,
    numberOfStopsAway: 2,
    proximityText: "2 stops away",
    occupancy: null,
    trackingState: "live",
    vehicleRecordedAtTime: NOW(),
    vehicleRef: `MTA NYCT_${route}-${stopId}`,
    tripId: `trip-${route}-${stopId}`,
    schedulePunctuality: "on_time",
    scheduleDeltaMinutes: 0,
    observationAgeSeconds: 20,
  };
}

function monitoring(stopId: string, routes: string[]) {
  return {
    stopCode: stopId,
    responseTimestamp: NOW(),
    fetchedAt: NOW(),
    arrivals: routes.map((r, i) => arrival(r, 4 + i * 3, stopId)),
    alerts: [],
  };
}

async function setup(page: Page, vehicles: { id: string; route: string }[] = []) {
  await mockNetworkMapApi(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ lat: 40.6149, lon: -74.1345, at: new Date().toISOString() }),
    );
  });
  await page.route("**/api/health", (r) => r.fulfill({ json: { fixtureMode: false } }));
  await page.route("**/api/vehicles", (r) =>
    r.fulfill({
      json: {
        asOf: NOW(),
        fetchedAt: NOW(),
        source: "fixture",
        routes: [],
        vehicles: vehicles.map((v) => ({
          ...v,
          lat: 40.6149,
          lon: -74.1345,
          directionId: 0,
          bearing: 90,
        })),
      },
    }),
  );
  // Stop A serves SIM3C and SIM34, stop B serves SIM33.
  await mockGtfsGeoNearbyStops(
    page,
    [
      { stopId: "200535", name: "Victory Blvd / Mountainview Av", lat: 40.615, lon: -74.135 },
      { stopId: "203614", name: "Schmidts Ln / Slosson Av", lat: 40.6155, lon: -74.1335 },
    ],
    "to_city",
    { "200535": ["SIM3C", "SIM34"], "203614": ["SIM33"] },
  );
  await page.route("**/api/stops/monitoring?*", (r) =>
    r.fulfill({
      json: {
        "200535": monitoring("200535", ["SIM3C", "SIM34"]),
        "203614": monitoring("203614", ["SIM33"]),
      },
    }),
  );
}

async function openPicker(page: Page) {
  await page.getByRole("button", { name: "Map layers", exact: true }).click();
  await page.getByRole("button", { name: /^Filter lines/ }).click();
  const picker = page.getByRole("group", { name: "Filter lines" });
  await expect(picker).toBeVisible();
  return picker;
}

test.describe("line filter (mobile)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("filters Nearby stops and arrivals, persists, and clears from the list", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    const cards = page.locator(".nearby-stops .stop-card");
    await expect(cards).toHaveCount(2, { timeout: 20_000 });

    const picker = await openPicker(page);
    await picker.getByRole("button", { name: "SIM33", exact: true }).click();
    await picker.getByRole("button", { name: "Done" }).click();
    await page.keyboard.press("Escape");

    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Schmidts");
    await expect(page.locator(".nearby-stops")).not.toContainText("SIM3C");
    const note = page.locator(".line-filter-note");
    await expect(note).toContainText("SIM33");
    await expect(page.getByTestId("line-filter-badge")).toHaveText("1");

    // Same pattern as favorites: localStorage, restored on reload.
    await page.reload();
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-line-filter", "SIM33", {
      timeout: 20_000,
    });
    await expect(cards).toHaveCount(1, { timeout: 20_000 });

    await note.getByRole("button", { name: "Show all lines" }).click();
    await expect(cards).toHaveCount(2);
    await expect(note).toHaveCount(0);
    await expect(page.getByTestId("line-filter-badge")).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("statentransit.lineFilter"))).toBe("[]");
  });

  test("picks several lines; arrivals on other lines at a kept stop are hidden", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    await expect(page.locator(".nearby-stops .stop-card")).toHaveCount(2, { timeout: 20_000 });
    const picker = await openPicker(page);
    await picker.getByRole("button", { name: "SIM33", exact: true }).click();
    await picker.getByRole("button", { name: "SIM3C", exact: true }).click();
    await expect(page.locator(".network-map-host")).toHaveAttribute(
      "data-line-filter",
      "SIM3C,SIM33",
    );
    await picker.getByRole("button", { name: "Done" }).click();
    await page.keyboard.press("Escape");
    const list = page.locator(".nearby-stops");
    await expect(list.locator(".stop-card")).toHaveCount(2);
    await expect(list).toContainText("SIM3C");
    await expect(list).not.toContainText("SIM34");
  });

  test("the picker fits above the sheet and the sheet stays put", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
      timeout: 20_000,
    });
    const sheet = page.locator(".sheet");
    const snap = await sheet.getAttribute("data-snap");
    const picker = await openPicker(page);
    const p = (await picker.boundingBox())!;
    const s = (await sheet.boundingBox())!;
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y + p.height).toBeLessThanOrEqual(s.y + 0.5);
    // Every chip is reachable without scrolling the picker.
    const last = picker.locator(".layers-line").last();
    const l = (await last.boundingBox())!;
    expect(l.y + l.height).toBeLessThanOrEqual(p.y + p.height);
    await expect(sheet).toHaveAttribute("data-snap", snap ?? "half");
  });

  test("hides other lines' buses on the map", async ({ page }) => {
    await setup(page, [
      { id: "b8", route: "SIM8" },
      { id: "b22", route: "SIM22" },
    ]);
    await page.goto("/");
    await expect(page.locator(".bus-marker")).toHaveCount(2, { timeout: 20_000 });
    const picker = await openPicker(page);
    await picker.getByRole("button", { name: "SIM22", exact: true }).click();
    await expect(page.locator(".bus-marker")).toHaveCount(1);
    await expect(page.locator('.bus-marker-disc[title="SIM8"]')).toHaveCount(0);
    await picker.getByRole("button", { name: "Show all" }).click();
    await expect(page.locator(".bus-marker")).toHaveCount(2);
  });
});
