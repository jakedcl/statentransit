import { expect, test } from "@playwright/test";
import { mockGtfsGeoApi } from "./helpers/mock-network-map-api";

test("Arrivals uses the saved spot and reserves two cards while stops load", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("statentransit.userLocation", JSON.stringify({
      lat: 40.6087, lon: -74.153, at: new Date().toISOString(),
    }));
  });
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 1_000_000,
    uploadThroughput: 750_000,
  });

  let releaseNearby!: () => void;
  const ready = new Promise<void>((resolve) => { releaseNearby = resolve; });
  await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: false } }));
  await mockGtfsGeoApi(page);
  await page.route("**/api/stops/nearby*", async (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("lat")).toBe("40.6087");
    expect(query.get("lon")).toBe("-74.153");
    await ready;
    await route.fulfill({
      json: {
        commute: "to_city",
        stops: [0, 1].map((i) => ({
          stopId: String(200535 + i), name: "Victory Blvd / Stop " + i,
          lat: 40.6087, lon: -74.153, walkMinutes: 2, distanceMeters: 50,
          directionLabel: "To Manhattan",
        })),
      },
    });
  });
  await page.route("**/api/stops/*/monitoring", (route) => route.fulfill({
    json: { arrivals: [], alerts: [] },
  }));
  await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({
    json: {
      "200535": { arrivals: [], alerts: [] },
      "200536": { arrivals: [], alerts: [] },
    },
  }));
  await page.route("**/api/vehicles", (route) => route.fulfill({ json: { vehicles: [] } }));

  await page.goto("/");
  const loading = page.locator(".arrivals-skeleton--cards > li");
  await expect(loading).toHaveCount(2);
  await expect(page.getByText("Finding nearby stops…")).toHaveCount(0);
  // The shell owns the map now; Arrivals no longer embeds its own strip.
  await expect(page.locator(".arrivals-map-strip")).toHaveCount(0);

  const bar = page.locator(".where-to-bar");
  const before = (await bar.boundingBox())?.y;
  const listTop = (await loading.first().boundingBox())?.y;
  releaseNearby();

  await expect(loading).toHaveCount(0);
  const cards = page.locator(".arrivals-stop-list .stop-card");
  await expect(cards).toHaveCount(2);
  expect((await bar.boundingBox())?.y).toBe(before);
  expect((await cards.first().boundingBox())?.y).toBe(listTop);
});
