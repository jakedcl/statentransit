import { expect, test, type Page } from "@playwright/test";
import { mockNetworkMapApi } from "./helpers/mock-network-map-api";

const HOME = { lat: 40.6149, lon: -74.1345 };

async function countApi(page: Page, ms: number) {
  const hits: string[] = [];
  const documents: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/")) hits.push(new URL(url).pathname);
    if (req.resourceType() === "document") documents.push(url);
  });
  return {
    hits,
    documents,
    async wait() {
      await page.waitForTimeout(ms);
    },
  };
}

test("GPS jitter on load does not spam nearby refreshes", async ({ page }) => {
  await page.addInitScript((home) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...home, at: new Date().toISOString(), source: "gps" }),
    );
    let n = 0;
    const fix = () => {
      n += 1;
      const drift = ((n % 9) - 4) * 0.00005;
      return {
        coords: {
          latitude: home.lat + drift,
          longitude: home.lon + drift * 0.6,
          accuracy: 18,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition;
    };
    navigator.geolocation.getCurrentPosition = (ok) => {
      setTimeout(() => ok(fix()), 30);
    };
    navigator.geolocation.watchPosition = (ok) => {
      ok(fix());
      return window.setInterval(() => ok(fix()), 400);
    };
    navigator.geolocation.clearWatch = (id) => window.clearInterval(id);
  }, HOME);

  await mockNetworkMapApi(page);
  const counts = await countApi(page, 8_000);
  await page.goto("/");
  await expect(page.locator(".stop-card--arrivals").first()).toBeVisible({ timeout: 20_000 });
  await counts.wait();

  const board = counts.hits.filter((path) => path === "/api/live/board").length;
  const monitoring = counts.hits.filter((path) => path === "/api/stops/monitoring").length;
  expect(counts.documents.length).toBe(1);
  expect(board).toBeGreaterThanOrEqual(1);
  expect(board).toBeLessThanOrEqual(2);
  expect(monitoring).toBeLessThanOrEqual(2);

  const spinning = page.locator(".icon-refresh--loading");
  await expect(spinning).toHaveCount(0);
});

test("location denied loads active routes once", async ({ page, context }) => {
  await context.clearPermissions();
  await page.addInitScript(() => {
    localStorage.removeItem("statentransit.userLocation");
    const error = { code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError;
    navigator.geolocation.getCurrentPosition = (_ok, no) => no?.(error);
    navigator.geolocation.watchPosition = (_ok, no) => {
      no?.(error);
      return 0;
    };
  });
  await mockNetworkMapApi(page);
  const counts = await countApi(page, 4_000);
  await page.goto("/");
  await expect(page.getByText("Find your bus.")).toBeVisible({ timeout: 10_000 });
  await counts.wait();
  expect(counts.documents.length).toBe(1);
  expect(counts.hits.filter((path) => path === "/api/routes/active").length).toBe(1);
});

test("a missing chunk reloads at most once", async ({ page }) => {
  await mockNetworkMapApi(page);
  await page.goto("/");
  await expect(page.locator(".network-map-host")).toHaveAttribute("data-map-init", /.+/, {
    timeout: 25_000,
  });

  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.evaluate(() => {
      window.dispatchEvent(new Event("vite:preloadError"));
    }),
  ]);

  const afterFirst = await page.evaluate(() => {
    const version =
      document.querySelector('script[type="module"]')?.getAttribute("src") ?? "app";
    return sessionStorage.getItem(`st.chunkReload:${version}`);
  });
  expect(afterFirst).toBe("1");

  let extraNavigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) extraNavigations += 1;
  });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("vite:preloadError"));
  });
  await page.waitForTimeout(800);
  expect(extraNavigations).toBe(0);
  expect(page.url()).toContain("/");
});
