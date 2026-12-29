import { expect, test, type Page } from "@playwright/test";
import { chooseMyLocation, homeLocationButton } from "./helpers/home-location";
import { mockGtfsGeoNearbyStops, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const SI = { lat: 40.6149, lon: -74.1345 };

type Script = {
  /** Low-accuracy (Wi-Fi/cell) request: delay then answer, or an error code. */
  quick: { ms: number; fix?: { lat: number; lon: number }; error?: number };
  /** High-accuracy (GPS) request: delay then answer, or an error code; `hang` never answers. */
  precise: { ms: number; fix?: { lat: number; lon: number }; error?: number; hang?: boolean };
};

/** Replace the browser's geolocation with a scripted device (changeable at runtime via window.__geo). */
async function scriptDevice(page: Page, script: Script) {
  await page.addInitScript((initial) => {
    const w = window as unknown as { __geo: typeof initial; __geoCalls: boolean[] };
    w.__geo = initial;
    w.__geoCalls = [];
    const pos = (fix: { lat: number; lon: number }) =>
      ({
        coords: { latitude: fix.lat, longitude: fix.lon, accuracy: 30, heading: null },
        timestamp: Date.now(),
      }) as GeolocationPosition;
    navigator.geolocation.getCurrentPosition = (ok, no, opts) => {
      const high = opts?.enableHighAccuracy === true;
      w.__geoCalls.push(high);
      const s = high ? w.__geo.precise : w.__geo.quick;
      if ("hang" in s && s.hang) return;
      setTimeout(() => {
        if (s.error) no?.({ code: s.error } as GeolocationPositionError);
        else if (s.fix) ok(pos(s.fix));
      }, s.ms);
    };
    navigator.geolocation.watchPosition = () => 0;
    navigator.geolocation.clearWatch = () => undefined;
  }, script);
}

async function setDevice(page: Page, script: Script) {
  await page.evaluate((s) => {
    (window as unknown as { __geo: Script }).__geo = s;
  }, script);
}

async function mapCenter(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as HTMLElement & {
      __maplibreMap?: import("maplibre-gl").Map;
    };
    const c = host.__maplibreMap!.getCenter();
    return { lat: c.lat, lon: c.lng };
  });
}

async function openMap(page: Page) {
  await mockNetworkMapApi(page);
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { asOf: new Date().toISOString(), vehicles: [], routes: [] } }),
  );
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 20_000,
  });
}

test.describe("use my location: slow or flaky device GPS", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("a quick Wi-Fi/cell fix centers the map even though GPS never answers", async ({ page }) => {
    await scriptDevice(page, {
      quick: { ms: 200, fix: SI },
      precise: { ms: 0, hang: true },
    });
    await openMap(page);
    await chooseMyLocation(page);
    await expect
      .poll(async () => Math.abs((await mapCenter(page)).lat - SI.lat), { timeout: 8_000 })
      .toBeLessThan(0.01);
    await expect(page.getByText("Finding you…")).toHaveCount(0);
    await expect(page.getByText(/Turn on location|Couldn’t find you/)).toHaveCount(0);
    // It asked for both a low- and a high-accuracy fix.
    const calls = await page.evaluate(
      () => (window as unknown as { __geoCalls: boolean[] }).__geoCalls,
    );
    expect(calls).toContain(true);
    expect(calls).toContain(false);
  });

  test("a later precise fix refines the dot but does not pull the map back", async ({ page }) => {
    await scriptDevice(page, {
      quick: { ms: 100, fix: SI },
      precise: { ms: 1_500, fix: { lat: SI.lat + 0.003, lon: SI.lon + 0.003 } },
    });
    await openMap(page);
    await chooseMyLocation(page);
    await expect
      .poll(async () => Math.abs((await mapCenter(page)).lat - SI.lat), { timeout: 8_000 })
      .toBeLessThan(0.005);
    const centered = await mapCenter(page);
    await page.waitForTimeout(2_500); // the precise fix lands ~300 m away
    const after = await mapCenter(page);
    expect(Math.abs(after.lat - centered.lat)).toBeLessThan(1e-4);
    expect(Math.abs(after.lon - centered.lon)).toBeLessThan(1e-4);
  });

  test("a timeout keeps your saved location and says to try again, not that location is off", async ({
    page,
  }) => {
    await page.addInitScript((loc) => {
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({ ...loc, at: new Date().toISOString(), source: "gps" }),
      );
    }, SI);
    await scriptDevice(page, { quick: { ms: 50, error: 3 }, precise: { ms: 50, error: 3 } });
    await openMap(page);
    await homeLocationButton(page).click();
    await page.getByRole("menuitem", { name: "Use my location" }).click();
    await expect(page.getByText(/Couldn’t find you yet/)).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText(/Turn on location/)).toHaveCount(0);
    const saved = await page.evaluate(() => localStorage.getItem("statentransit.userLocation"));
    expect(saved).not.toBeNull();
  });

  test("permission denied still says to turn location on", async ({ page }) => {
    await scriptDevice(page, { quick: { ms: 50, error: 1 }, precise: { ms: 50, error: 1 } });
    await openMap(page);
    await chooseMyLocation(page);
    await expect(page.getByText("Turn on location to center the map.")).toBeVisible({
      timeout: 8_000,
    });
  });

  test("home: a timed-out first lookup offers Try again, which works once the device answers", async ({
    page,
  }) => {
    await mockGtfsGeoNearbyStops(page, [
      { stopId: "200535", name: "VICTORY BLVD/MOUNTAINVIEW AV", lat: SI.lat, lon: SI.lon },
    ]);
      await page.route("**/api/live/board?*", (route) =>
    route.fulfill({
      json: {
        asOf: new Date().toISOString(),
        vehicles: [],
        vehiclesFetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        monitoring: {},
        activeRoutes: [],
      },
    }),
  );

await page.route("**/api/stops/monitoring?*", (route) =>
      route.fulfill({ json: { "200535": { arrivals: [], alerts: [] } } }),
    );
    await scriptDevice(page, { quick: { ms: 50, error: 3 }, precise: { ms: 50, error: 3 } });
    await openMap(page);
    await expect(page.getByText("Couldn’t find you.")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Find your bus.")).toHaveCount(0);

    await setDevice(page, { quick: { ms: 50, fix: SI }, precise: { ms: 50, fix: SI } });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Couldn’t find you.")).toHaveCount(0, { timeout: 8_000 });
    await expect(page.getByRole("heading", { name: /Nearby stops/i })).toBeVisible({
      timeout: 10_000,
    });
  });
});
