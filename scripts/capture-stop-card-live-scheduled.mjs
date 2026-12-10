#!/usr/bin/env node
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
const BASE = "http://127.0.0.1:4173";

const liveIso = new Date(Date.now() + 8 * 60_000).toISOString();
const schedIso = new Date(Date.now() + 38 * 60_000).toISOString();

const monitoring = {
  stopCode: "200097",
  responseTimestamp: new Date().toISOString(),
  fetchedAt: new Date().toISOString(),
  cacheAgeSeconds: null,
  arrivals: [
    {
      lineRef: "MTA NYCT_SIM33C",
      routeShortName: "SIM33C",
      directionId: 0,
      destinationName: "MIDTOWN via CHURCH via MADISON AV",
      expectedArrivalTime: liveIso,
      aimedArrivalTime: liveIso,
      minutesAway: 8,
      distanceFromStopMeters: 400,
      numberOfStopsAway: 3,
      proximityText: "3 stops away",
      occupancy: { summary: "seatsAvailable" },
      trackingState: "live",
      vehicleRecordedAtTime: new Date().toISOString(),
      vehicleRef: "MTA NYCT_1648",
      tripId: "trip-live",
      monitored: true,
      progressStatus: [],
      schedulePunctuality: "on_time",
      scheduleDeltaMinutes: 0,
      observationAgeSeconds: 12,
    },
    {
      lineRef: "MTA NYCT_SIM33C",
      routeShortName: "SIM33C",
      directionId: 0,
      destinationName: "MIDTOWN via CHURCH via MADISON AV",
      expectedArrivalTime: null,
      aimedArrivalTime: schedIso,
      minutesAway: 38,
      distanceFromStopMeters: null,
      numberOfStopsAway: null,
      proximityText: null,
      occupancy: null,
      trackingState: "scheduled",
      vehicleRecordedAtTime: null,
      vehicleRef: null,
      tripId: null,
      monitored: false,
      progressStatus: [],
      schedulePunctuality: null,
      scheduleDeltaMinutes: null,
      observationAgeSeconds: null,
    },
  ],
  alerts: [],
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.route("**/api/stops/*/monitoring*", (route) =>
  route.fulfill({ json: monitoring }),
);
await page.goto(`${BASE}/stop/200097`);
await page.waitForSelector(".stop-card--arrivals .stop-route-group");
await page.screenshot({
  path: join(OUT, "stop-card-live-and-scheduled-390x844.png"),
  fullPage: false,
});
await browser.close();
console.log(join(OUT, "stop-card-live-and-scheduled-390x844.png"));