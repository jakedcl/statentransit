#!/usr/bin/env node
/**
 * Trip planner suggestion + no-route screenshots (375×812).
 * Usage: node scripts/capture-planner-search-screenshots.mjs <baseUrl> <outPrefix>
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const outPrefix = process.argv[3] ?? "planner";
if (!baseUrl) {
  console.error(
    "Usage: node scripts/capture-planner-search-screenshots.mjs <baseUrl> <outPrefix>",
  );
  process.exit(1);
}

const OUT = "/opt/cursor/artifacts/planner-search-pr";
mkdirSync(OUT, { recursive: true });

const CASTLETON = { lat: 40.6135, lon: -74.1215 };

async function openPlanner(page) {
  await page.addInitScript((loc) => {
    localStorage.setItem(
      "statentransit.userLocation",
      JSON.stringify({ ...loc, at: new Date().toISOString(), label: "Castleton Corners" }),
    );
  }, CASTLETON);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${baseUrl}/plan?to=1`);
  await page.waitForSelector("#trip-end");
  await page.waitForSelector("#trip-start");
}

async function shotSuggestions(page, name, query) {
  await openPlanner(page);
  const to = page.locator("#trip-end");
  await to.fill("");
  await to.fill(query);
  await page.waitForSelector(".plan-suggestions:not([hidden])", { timeout: 30_000 });
  await page.waitForTimeout(400);
  const path = join(OUT, `${outPrefix}-${name}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

async function shotNoRoute(page) {
  await openPlanner(page);
  await page.route("**/api/trip/plan?*", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        asOf: new Date().toISOString(),
        scheduleReliable: true,
        options: [],
        noGoodRoute: true,
        reason: "not_running",
        nextServiceAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
        message: "No good direct SIM route to this destination",
        nearestDestinationStop: null,
        limits: { originWalkMaxMiles: 0.5, destWalkMaxMiles: 0.4, monitoredBoardStops: 5 },
      }),
    });
  });
  await page.locator("#trip-end").fill("80 Wall Street");
  await page.waitForSelector(".plan-suggestions:not([hidden])", { timeout: 30_000 });
  await page.getByRole("option").first().click();
  await page.getByText("No direct SIM for this trip.").waitFor({ timeout: 15_000 });
  await page.waitForTimeout(300);
  const path = join(OUT, `${outPrefix}-no-direct-sim.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(path);
}

const browser = await chromium.launch();
const page = await browser.newPage();
try {
  await shotSuggestions(page, "wall-st-suggestions", "Wall St");
  await shotSuggestions(page, "port-authority-suggestions", "Port Authority");
  await shotNoRoute(page);
} finally {
  await browser.close();
}