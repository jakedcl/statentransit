#!/usr/bin/env node
/**
 * UI polish step 3: map status placement (planner full sheet + desktop).
 * Usage: npm run build && npx wrangler dev --local --port 4173 &
 *   node scripts/capture-ui-polish-step3-screenshots.mjs http://127.0.0.1:4173 <label>
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const label = process.argv[3];
if (!baseUrl || !label) {
  console.error(
    "Usage: node scripts/capture-ui-polish-step3-screenshots.mjs <baseUrl> <label>",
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
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
    }),
  );
}

async function shot(page, name, size) {
  const path = join(OUT, `${label}-${name}-${size}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

async function waitMapStatus(page) {
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForSelector(".shell-map__status", { timeout: 15_000 });
  await page.waitForTimeout(500);
}

async function plannerShots(page, heights) {
  for (const h of heights) {
    await page.setViewportSize({ width: 375, height: h });
    await page.goto(`${baseUrl}/plan?to=1`);
    await page.waitForSelector("#trip-end", { timeout: 30_000 });
    await waitMapStatus(page);
    await shot(page, "planner-status", `${375}x${h}`);
  }
}

const browser = await chromium.launch();
const mobile = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});
await wireMocks(mobile);
await plannerShots(mobile, [812, 667]);
await mobile.close();

const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await wireMocks(desktop);
await desktop.goto(`${baseUrl}/`);
await waitMapStatus(desktop);
await shot(desktop, "desktop-home-status", "1280x800");

await browser.close();
console.log(`Wrote ${label} screenshots to ${OUT}`);