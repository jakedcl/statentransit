#!/usr/bin/env node
/**
 * Planner full-sheet map status placement (375×812 / 375×667).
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
    route.fulfill({ json: { asOf: new Date().toISOString(), routes: [] } }),
  );
  await page.route("**/api/stops/monitoring?*", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
    }),
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});
await wireMocks(page);

for (const height of [812, 667]) {
  await page.setViewportSize({ width: 375, height });
  await page.goto(`${baseUrl}/plan?to=1`);
  await page.waitForSelector("#trip-end", { timeout: 30_000 });
  await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForSelector(".sheet__header .shell-map__status--in-sheet", {
    timeout: 15_000,
  });
  await page.waitForTimeout(500);
  const path = join(OUT, `${label}-planner-status-${375}x${height}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

await browser.close();
console.log(`Wrote ${label} screenshots to ${OUT}`);