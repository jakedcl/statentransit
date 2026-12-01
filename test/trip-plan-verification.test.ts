import { describe, expect, it } from "vitest";
import {
  dropDominatedCandidates,
  milesToMeters,
  relaxDestWalkIfNeeded,
  TRIP_DEST_WALK_MAX_MILES,
  TRIP_ORIGIN_WALK_MAX_MILES,
} from "../config/trip-planner";
import { isInRouteScope } from "../config/scope";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

const GRAND_CENTRAL = { lat: 40.7527, lon: -73.9772 };

const DESTINATIONS = [
  { name: "St. George", lat: 40.6437, lon: -74.0735 },
  { name: "Victory Blvd / Forest Ave", lat: 40.6256, lon: -74.1139 },
  { name: "33 Sawyer Ave", lat: 40.617394, lon: -74.126424 },
] as const;

describe("trip plan verification (Grand Central → SI)", () => {
  for (const dest of DESTINATIONS) {
    it(`returns in-scope options for ${dest.name}`, () => {
      const options = dropDominatedCandidates(
        relaxDestWalkIfNeeded(
          gtfsSchedule,
          GRAND_CENTRAL.lat,
          GRAND_CENTRAL.lon,
          dest.lat,
          dest.lon,
        ),
      );
      for (const row of options) {
        expect(isInRouteScope(row.routeShortName)).toBe(true);
        expect(row.walkFromMeters).toBeLessThanOrEqual(
          milesToMeters(TRIP_DEST_WALK_MAX_MILES + 0.21) + 50,
        );
        expect(row.walkToMeters).toBeLessThanOrEqual(
          milesToMeters(TRIP_ORIGIN_WALK_MAX_MILES) + 50,
        );
      }
      // Log-friendly summary for CI output when debugging
      const summary = options.slice(0, 5).map(
        (o) =>
          `${o.routeShortName} (${o.walkToMinutes}/${o.walkFromMinutes} min walk, alight ${o.alightStopName})`,
      );
      console.warn(`[trip-verify] ${dest.name}: ${options.length} options — ${summary.join(" | ") || "none"}`);
      if (options.length) {
        expect(summary.join("; ").length).toBeGreaterThan(0);
      }
    });
  }
});