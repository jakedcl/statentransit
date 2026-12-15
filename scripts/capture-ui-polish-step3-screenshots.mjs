#!/usr/bin/env node
/**
 * UI polish step 3: map status chip + floating map controls (375×812).
 * Usage: npm run build && npx wrangler dev --local --port 4173 &
 *   node scripts/capture-ui-polish-step3-screenshots.mjs http://127.0.0.1:4173 before|after
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const label = process.argv[3];
if (!baseUrl || !label || !/^(before|after)$/.test(label)) {
  console.error(
    "Usage: node scripts/capture-ui-polish-step3-screenshots.mjs <baseUrl> before|after",
  );
  process.exit(1);
}

const OUT = join("/opt/cursor/artifacts", "ui-polish-step3");
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

const NOW = () => new Date().toISOString();

async function wireMocks(page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/gtfs/geo*", (route) => route.fulfill({ json: { stops: {} } }));
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false } }),
  );
  await page.route("**/api/routes/status*", (route) =>
    route.fulfill({ json: { asOf: NOW(), routes: [] } }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
}

async function shot(page, name) {
  const path = join(OUT, `${label}-${name}-375x812.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

await wireMocks(page);

let vehicleRequests = 0;
await page.route("**/api/vehicles", (route) => {
  vehicleRequests += 1;
  return route.fulfill({
    json:
      vehicleRequests < 2
        ? { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" }
        : { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
  });
});

await page.goto(`${baseUrl}/map`);
await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
await page.evaluate(() => window.dispatchEvent(new Event("focus")));
await page.waitForSelector(".shell-map__status", { timeout: 15_000 });
await page.waitForTimeout(500);
await shot(page, "map-status");

await page.unroute("**/api/vehicles");
await page.route("**/api/vehicles", (route) =>
  route.fulfill({ json: { asOf: NOW(), vehicles: [] } }),
);

await page.goto(`${baseUrl}/`);
await page.waitForSelector("[data-map-controls]", { timeout: 15_000 });
await page.waitForTimeout(400);
await shot(page, "map-controls-home");

await browser.close();
console.log(`Wrote ${label} screenshots to ${OUT}`);