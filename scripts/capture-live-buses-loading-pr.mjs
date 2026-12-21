import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const OUT = "/opt/cursor/artifacts";
const FULL_JSON = readFileSync("src/data/gtfs-network-map.json", "utf8");
const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const full = JSON.parse(FULL_JSON);
const slim = {
  builtAt: full.builtAt,
  routeCount: full.routeCount,
  routes: full.routes,
  stops: full.stops,
  linesEtag: JSON.parse(LINES_JSON).etag,
  geometry: full.geometry,
};

const vehicle = {
  id: "screenshot-bus",
  route: "SIM22",
  lineRef: "MTA NYCT_SIM22",
  directionId: 0,
  direction: "Midtown",
  lat: 40.615,
  lon: -74.12,
  bearing: 45,
  occupancy: null,
};

async function mock(page) {
  await page.route("**/api/network/map", (r) => r.fulfill({ json: slim }));
  await page.route("**/api/network/lines", (r) =>
    r.fulfill({ json: JSON.parse(LINES_JSON) }),
  );
  await page.route("**/api/stops/monitoring?*", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/routes/status?*", (r) =>
    r.fulfill({ json: { routes: [], scheduleReliable: true } }),
  );
  let first = true;
  await page.route("**/api/vehicles", async (r) => {
    if (first) {
      first = false;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    await r.fulfill({
      json: {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        feedStatus: "ok",
        vehicles: [vehicle],
      },
    });
  });
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const { w, h, name } of [
  { w: 1280, h: 800, name: "live-buses-desktop-1280x800.png" },
  { w: 375, h: 812, name: "live-buses-mobile-375x812.png" },
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await mock(page);
  await page.goto("http://127.0.0.1:8787/map");
  await page.waitForFunction(() => document.querySelectorAll(".bus-marker-root").length >= 1, {
    timeout: 15_000,
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}`, fullPage: false });
  await page.close();
}
await browser.close();
console.log("wrote screenshots to", OUT);