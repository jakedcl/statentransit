import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DOWNTOWN_HUB } from "../config/downtown-hub.data";
import { semanticDirectionForRouteGtfs } from "../config/route-travel-semantic";
import { findNearbyForTravelFilter } from "../config/nearby-sim-stops";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { prepareNearbyArrivalsDisplay } from "../client/lib/nearby-feed-display";
import { stopNextServiceIso } from "../client/lib/nearby-stop-service";
import type { StopMonitoringPayload } from "../client/lib/types";

const schedule = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));

function siBoundRouteAt(stopId: string): { route: string; directionId: 0 | 1 } {
  for (const [route, dirs] of Object.entries(
    schedule.routeDirectionBoardStops as Record<string, Record<string, string[]>>,
  )) {
    for (const [dir, ids] of Object.entries(dirs)) {
      const directionId = dir === "1" ? 1 : 0;
      if (ids.includes(stopId) && semanticDirectionForRouteGtfs(schedule, route, directionId) === 1) {
        return { route, directionId };
      }
    }
  }
  return { route: "SIM1", directionId: 1 };
}

function minutesFor(stopId: string): number {
  let h = 0;
  for (const c of stopId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 2 + (h % 40);
}

describe("Downtown hub soonest order after route dedupe", () => {
  it("sorts visible nearby stops by next merged arrival", () => {
    const { stops } = findNearbyForTravelFilter(
      gtfsSchedule,
      DOWNTOWN_HUB.lat,
      DOWNTOWN_HUB.lon,
      "to_staten_island",
      undefined,
      15,
    );
    const now = new Date();
    const monitoring: Partial<Record<string, StopMonitoringPayload | null>> = {};
    for (const stop of stops) {
      const mins = minutesFor(stop.stopId);
      const iso = new Date(now.getTime() + mins * 60_000).toISOString();
      const { route: routeShortName, directionId } = siBoundRouteAt(stop.stopId);
      monitoring[stop.stopId] = {
        asOf: now.toISOString(),
        arrivals: [
          {
            routeShortName,
            directionId,
            expectedArrivalTime: iso,
            aimedArrivalTime: iso,
            minutesAway: mins,
            trackingState: "live",
            vehicleRef: `v-${stop.stopId}`,
            tripId: `t-${stop.stopId}`,
          },
        ],
      };
    }
    const display = prepareNearbyArrivalsDisplay(
      stops,
      monitoring,
      "to_staten_island",
      gtfsSchedule,
      { order: "soonest" },
    );
    const orderMins = display.stops.map((stop) => {
      const iso = stopNextServiceIso(display.monitoring[stop.stopId], undefined, now);
      return iso ? Math.round((Date.parse(iso) - now.getTime()) / 60_000) : Number.POSITIVE_INFINITY;
    });
    for (let i = 1; i < orderMins.length; i++) {
      expect(orderMins[i]).toBeGreaterThanOrEqual(orderMins[i - 1]!);
    }
  });
});