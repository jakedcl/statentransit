#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const repo = process.argv[2] ?? "/agent/repos/statentransit";
const OUT = join("/opt/cursor/artifacts/layers-panel-heights");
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

const heights = [812, 740, 667, 567];
const browser = await chromium.launch();
for (const height of heights) {
  const page = await browser.newPage({
    viewport: { width: 375, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await mockMap(page);
  await page.goto(`${BASE}/`);
  await page.waitForSelector(".maplibregl-canvas", { timeout: 25_000 });
  await page.getByRole("button", { name: "Map layers" }).click();
  await page.waitForSelector("#layers-panel");
  await page.waitForTimeout(350);
  const panel = page.locator("#layers-panel");
  const measurements = await panel.evaluate(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect().height : null;
    };
    const pills = [...document.querySelectorAll(".layers-direction__pill")].map((el) =>
      el.getBoundingClientRect().height,
    );
    const panelEl = document.getElementById("layers-panel");
    const panelBox = panelEl?.getBoundingClientRect();
    return {
      panelTop: panelBox ? Math.round(panelBox.top) : null,
      panelHeight: panelBox ? Math.round(panelBox.height) : null,
      close: box(".layers-panel__close"),
      showLiveBuses: box(".layers-switch"),
      directionPills: pills,
      legend: box(".layers-panel__legend"),
      panelClientHeight: panelEl?.clientHeight ?? null,
      panelScrollHeight: panelEl?.scrollHeight ?? null,
    };
  });
  console.log(`375x${height}`, JSON.stringify(measurements));
  await page.screenshot({
    path: join(OUT, `layers-panel-375x${height}.png`),
    fullPage: false,
  });
  await page.close();
}
await browser.close();
console.log("Wrote screenshots to", OUT);