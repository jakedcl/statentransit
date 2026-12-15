#!/usr/bin/env node
/**
 * 375×812 bus card on route timeline — occupancy null shows "Passenger info unavailable" before polish.
 * Usage: node scripts/capture-occupancy-bus-detail-screenshots.mjs <baseUrl> <outName>
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const baseUrl = process.argv[2]?.replace(/\/$/, "");
const outName = process.argv[3] ?? "occupancy-bus-detail";
if (!baseUrl) {
  console.error(
    "Usage: node scripts/capture-occupancy-bus-detail-screenshots.mjs <baseUrl> <outName>",
  );
  process.exit(1);
}

const OUT = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });

const NOW = () => new Date().toISOString();

const stop = (stopId, name) => ({ stopId, name, lat: 40.6, lon: -74.1, dropOffOnly: false });
const TO_CITY = Array.from({ length: 12 }, (_, i) => stop(`10${i}`, `STOP ${i + 1} ST`));

function bus(partial) {
  return {
    routeShortName: "SIM1",
    destinationName: "MIDTOWN",
    currentStopName: "STOP 4 ST",
    numberOfStopsAway: 3,
    distanceFromStopMeters: 400,
    proximityText: "3 stops away",
    trackingState: "live",
    observationAgeSeconds: 5,
    directionId: 0,
    occupancy: null,
    ...partial,
  };
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });

await page.addInitScript(() => {
  localStorage.removeItem("statentransit.userLocation");
  localStorage.setItem("statentransit.commuteDirection", "to_city");
  sessionStorage.removeItem("statentransit.directionManualOverride");
});

await page.route("**/api/health", (route) => route.fulfill({ json: { fixtureMode: true } }));
await page.route("**/api/vehicles", (route) =>
  route.fulfill({
    json: {
      asOf: NOW(),
      fetchedAt: NOW(),
      source: "fixture",
      routes: [],
      vehicles: [],
      feedStatus: "ok",
    },
  }),
);
await page.route("**/api/alerts*", (route) => route.fulfill({ json: { alerts: [] } }));
await page.route("**/api/routes/SIM1/layout", (route) =>
  route.fulfill({
    json: {
      route: "SIM1",
      directions: [{ directionId: 0, directionLabel: "To Manhattan", stops: TO_CITY }],
    },
  }),
);
await page.route("**/api/routes/SIM1/vehicles", (route) =>
  route.fulfill({
    json: {
      lineRef: "MTA NYCT_SIM1",
      responseTimestamp: NOW(),
      fetchedAt: NOW(),
      alerts: [],
      vehicles: [
        bus({
          vehicleRef: "MTA NYCT_1702",
          nextStopId: "1018",
          minutesAway: 14,
        }),
      ],
    },
  }),
);

await page.goto(`${baseUrl}/route/SIM1`);
const busCard = page.locator(".route-bus").first();
await busCard.waitFor({ timeout: 30_000 });
await busCard.scrollIntoViewIfNeeded();
await page.waitForTimeout(400);

const path = join(OUT, `${outName}.png`);
await page.screenshot({ path, fullPage: false });
console.log(path);

const hasUnavailable = await page
  .getByText("Passenger info unavailable")
  .isVisible()
  .catch(() => false);
console.log("Passenger info unavailable visible:", hasUnavailable);

await browser.close();