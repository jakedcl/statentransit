import { expect, test, type Page } from "@playwright/test";
import { mockGtfsGeoApi, mockNetworkMapApi } from "./helpers/mock-network-map-api";

const HOME = { lat: 40.6149, lon: -74.1345 };
const MOVED = { lat: 40.6189, lon: -74.1305 };
const CHICAGO = { lat: 41.8781, lon: -87.6298 };

type Device = { fix?: { lat: number; lon: number }; error?: number; ms?: number };

/** A scripted device, changeable with `setDevice`, and a page that can be put in the background. */
async function open(
  page: Page,
  device: Device,
  stored: { source: "gps" | "custom"; hoursAgo: number; label?: string },
) {
  await page.addInitScript(
    ({ device, stored, home }) => {
      const w = window as unknown as { __device: typeof device; __hidden: boolean };
      w.__device = device;
      w.__hidden = false;
      Object.defineProperty(document, "visibilityState", {
        get: () => (w.__hidden ? "hidden" : "visible"),
      });
      navigator.geolocation.getCurrentPosition = (ok, no) => {
        const { fix, error, ms = 50 } = w.__device;
        setTimeout(() => {
          if (error) no?.({ code: error } as GeolocationPositionError);
          else if (fix)
            ok({
              coords: { latitude: fix.lat, longitude: fix.lon, accuracy: 30, heading: null },
              timestamp: Date.now(),
            } as GeolocationPosition);
        }, ms);
      };
      navigator.geolocation.watchPosition = () => 1;
      navigator.geolocation.clearWatch = () => undefined;
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const { hoursAgo, ...rest } = stored;
      localStorage.setItem(
        "statentransit.userLocation",
        JSON.stringify({
          ...home,
          ...rest,
          at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
        }),
      );
    },
    { device, stored, home: HOME },
  );
  await mockNetworkMapApi(page);
  await mockGtfsGeoApi(page);
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 25_000,
  });
}

const setDevice = (page: Page, device: Device) =>
  page.evaluate((d) => {
    (window as unknown as { __device: Device }).__device = d;
  }, device);

/** Leave the app and come back, `minutes` later by its clock. */
async function leaveAndReturn(page: Page, minutes: number) {
  await page.evaluate((ms) => {
    const w = window as unknown as { __hidden: boolean };
    w.__hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    const real = Date.now.bind(Date);
    Date.now = () => real() + ms;
    w.__hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  }, minutes * 60_000);
}

const storedLat = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("statentransit.userLocation")!).lat as number);

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`location freshness ${viewport.width}px`, () => {
    test.use({ viewport });

    test("the dot is gray without a pulse until the device answers", async ({ page }) => {
      await open(page, { fix: MOVED, ms: 4_000 }, { source: "gps", hoursAgo: 20 });
      const dot = page.locator(".map-marker-user-location");
      await expect(dot).toHaveClass(/network-user-location--old/);
      await expect(page.locator(".nearby-wave")).toHaveCount(0);
      await expect(dot).not.toHaveClass(/network-user-location--old/, { timeout: 8_000 });
      await expect(page.locator(".nearby-wave")).toHaveCount(1);
      expect(await storedLat(page)).toBeCloseTo(MOVED.lat, 4);
    });

    test("says it can't find you, keeps the list, and recovers", async ({ page }) => {
      await open(page, { error: 3 }, { source: "gps", hoursAgo: 20 });
      const note = page.getByTestId("location-lost-note");
      await expect(note).toContainText("Can’t find you right now.");
      await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
      await expect(page.locator(".network-user-location--old")).toHaveCount(1);
      await page.screenshot({ path: test.info().outputPath("lost.png") });
      await setDevice(page, { fix: MOVED, ms: 800 });
      await note.getByRole("button", { name: "Try again" }).click();
      await expect(note.getByRole("button", { name: "Locating…" })).toBeVisible();
      await expect(note).toHaveCount(0);
      await expect(page.locator(".network-user-location--old")).toHaveCount(0);
    });

    test("asks again when you come back, without blanking the list", async ({ page }) => {
      await open(page, { fix: HOME }, { source: "gps", hoursAgo: 0 });
      await expect(page.locator(".network-user-location--old")).toHaveCount(0);
      await setDevice(page, { fix: MOVED, ms: 1_500 });
      await leaveAndReturn(page, 30);
      await expect(page.locator(".network-user-location--old")).toHaveCount(1);
      await expect(page.locator(".stop-card--arrivals").first()).toBeVisible();
      await expect.poll(() => storedLat(page)).toBeCloseTo(MOVED.lat, 4);
      await expect(page.locator(".network-user-location--old")).toHaveCount(0);
    });

    test("a quick switch away does not gray the dot", async ({ page }) => {
      await open(page, { fix: HOME }, { source: "gps", hoursAgo: 0 });
      await expect(page.locator(".network-user-location--old")).toHaveCount(0);
      await setDevice(page, { error: 3 });
      await leaveAndReturn(page, 0.5);
      await page.waitForTimeout(500);
      await expect(page.locator(".network-user-location--old")).toHaveCount(0);
      await expect(page.getByTestId("location-lost-note")).toHaveCount(0);
    });

    test("leaving the area says so, and coming back returns to you", async ({ page }) => {
      await open(page, { fix: HOME }, { source: "gps", hoursAgo: 0 });
      await expect(page.locator(".map-marker-user-location")).toHaveCount(1);
      await setDevice(page, { fix: CHICAGO });
      await leaveAndReturn(page, 300);
      await expect(page.getByTestId("hub-note")).toContainText("outside the area these buses serve");
      await page.screenshot({ path: test.info().outputPath("outside.png") });
      await expect(page.locator(".map-marker-user-location")).toHaveCount(0);
      await setDevice(page, { fix: HOME });
      await leaveAndReturn(page, 300);
      await expect(page.getByTestId("hub-note")).toHaveCount(0);
      await expect(page.locator(".map-marker-user-location")).toHaveCount(1);
    });

    test("an hours-old picked spot offers your location, or stays", async ({ page }) => {
      await open(page, { fix: MOVED }, { source: "custom", hoursAgo: 5, label: "Home" });
      const note = page.getByTestId("old-spot-note");
      await expect(note).toContainText("Still showing Home.");
      await page.screenshot({ path: test.info().outputPath("old-spot.png") });
      await note.getByRole("button", { name: "Keep this spot" }).click();
      await expect(note).toHaveCount(0);
      expect(await storedLat(page)).toBeCloseTo(HOME.lat, 4);
      await page.reload();
      await expect(page.locator(".network-custom-location")).toHaveCount(1, { timeout: 25_000 });
      await expect(note).toHaveCount(0);
      await leaveAndReturn(page, 300);
      await note.getByRole("button", { name: "Use my location" }).click();
      await expect(page.locator(".map-marker-user-location")).toHaveCount(1);
      expect(await storedLat(page)).toBeCloseTo(MOVED.lat, 4);
    });
  });
}
