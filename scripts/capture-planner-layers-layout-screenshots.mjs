#!/usr/bin/env node
/**
 * Planner full-sheet layers placement (375×567 / 375×667 / 375×812), with and without bus-load status.
 * Usage: npm run build && npx wrangler dev --local --port 4173 &
 *   node scripts/capture-planner-layers-layout-screenshots.mjs http://127.0.0.1:4173 <git-sha-prefix>
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const label = process.argv[3] ?? "local";
if (!baseUrl) {
  console.error(
    "Usage: node scripts/capture-planner-layers-layout-screenshots.mjs <baseUrl> [label]",
  );
  process.exit(1);
}

const OUT = join("/opt/cursor/artifacts", "planner-layers-layout");
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync("src/data/network-map-lines.json", "utf8");
const MAP_JSON = readFileSync("src/data/gtfs-network-map.worker.json", "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

async function wireBaseMocks(page) {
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
    route.fulfill({ json: { vehicles: [], feedStatus: "ok" } }),
  );
}

async function wireBusFailure(page) {
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({
      json: { vehicles: [], feedStatus: "operator_failed", error: "feed_unavailable" },
    }),
  );
}

const heights = [567, 667, 812];

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  isMobile: true,
  hasTouch: true,
});

for (const mode of ["ok", "bus-fail"]) {
  if (mode === "ok") {
    await wireBaseMocks(page);
  } else {
    await wireBaseMocks(page);
    await wireBusFailure(page);
  }

  for (const height of heights) {
    await page.setViewportSize({ width: 375, height });
    await page.goto(`${baseUrl}/plan?to=1`);
    await page.waitForSelector("#trip-end", { timeout: 30_000 });
    await page.waitForSelector(".network-map-host[data-map-init]", { timeout: 30_000 });
    if (mode === "bus-fail") {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForSelector(".sheet__header .shell-map__status--in-sheet", {
        timeout: 15_000,
      });
    }
    await page.waitForTimeout(400);
    const name = `${label}-plan-layers-${mode}-${375}x${height}.png`;
    const path = join(OUT, name);
    await page.screenshot({ path, fullPage: false });
    console.log(path);
  }
}

await browser.close();
console.log(`Wrote screenshots to ${OUT}`);