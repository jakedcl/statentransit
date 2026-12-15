#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const repo = "/agent/repos/statentransit";
const phase = process.argv[2] ?? "after";
const OUT = join("/opt/cursor/artifacts/layers-inline-filter", phase);
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
mkdirSync(OUT, { recursive: true });

const LINES_JSON = readFileSync(join(repo, "src/data/network-map-lines.json"), "utf8");
const MAP_JSON = readFileSync(join(repo, "src/data/gtfs-network-map.worker.json"), "utf8");
const mapBody = JSON.stringify({
  ...JSON.parse(MAP_JSON),
  linesEtag: JSON.parse(LINES_JSON).etag ?? "local",
});

async function mockMap(page) {
  await page.route("**/api/network/lines", (route) =>
    route.fulfill({ body: LINES_JSON, contentType: "application/json" }),
  );
  await page.route("**/api/network/map", (route) =>
    route.fulfill({ body: mapBody, contentType: "application/json" }),
  );
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { fixtureMode: false } }),
  );
  await page.route("**/api/vehicles", (route) =>
    route.fulfill({ json: { vehicles: [], routes: [] } }),
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await mockMap(page);
await page.goto(`${BASE}/`);
await page.waitForSelector(".maplibregl-canvas", { timeout: 25_000 });
await page.getByRole("button", { name: "Map layers", exact: true }).click();
await page.waitForSelector("#layers-panel");
await page.waitForTimeout(400);

await page.screenshot({
  path: join(OUT, "layers-panel-open-375x812.png"),
  fullPage: false,
});

const isBefore = phase === "before";
if (isBefore) {
  await page.getByRole("button", { name: /Filter lines/i }).click();
  await page.waitForSelector("#line-filter-picker", { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.screenshot({
    path: join(OUT, "layers-line-picker-open-375x812.png"),
    fullPage: false,
  });
} else {
  await page.getByRole("button", { name: "SIM1", exact: true }).click();
  await page.waitForTimeout(400);
  await expectNoPicker(page);
  await page.screenshot({
    path: join(OUT, "layers-sim1-filtered-375x812.png"),
    fullPage: false,
  });
}

await browser.close();
console.log("Wrote screenshots to", OUT);

async function expectNoPicker(page) {
  const count = await page.locator("#line-filter-picker").count();
  if (count !== 0) throw new Error("line-filter-picker should not open");
}