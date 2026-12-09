#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const BASE =
  process.env.PREVIEW_URL ??
  "https://lurk-determined-heisenberg-a0zk1z-statentransit.statentransit.workers.dev";
const OUT = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const geo = { latitude: 40.7359, longitude: -73.9905 };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.context().setGeolocation(geo);
await page.context().grantPermissions(["geolocation"]);
await page.goto(`${BASE}/plan`);
await page.getByLabel("To", { exact: true }).fill("33 Sawyer Ave");
await page.getByRole("option", { name: /33 sawyer.*staten island/i }).click({ timeout: 60_000 });
await page.waitForSelector(".network-map-host[data-trip-route]", { timeout: 90_000 });
await page.waitForTimeout(4000);
const maxSeg = await page.locator(".network-map-host").getAttribute("data-trip-ride-max-seg-m");
console.log("data-trip-ride-max-seg-m", maxSeg);
await page.screenshot({ path: join(OUT, "live-preview-union-square-33-sawyer.png") });
await browser.close();
console.log("Wrote", join(OUT, "live-preview-union-square-33-sawyer.png"));