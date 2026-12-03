import { describe, expect, it } from "vitest";
import {
  findTripPlanCandidates,
  relaxDestWalkIfNeeded,
  TRIP_ORIGIN_WALK_RELAX_MILES,
} from "../config/trip-planner";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

const pattern = gtfsSchedule.routeDirectionPatterns!.SIM3C["1"][0];
const stops = gtfsSchedule.stops!;
const board = stops[pattern.stopIds[0]];
const alight = stops[pattern.stopIds[pattern.stopIds.length - 1]];
// Start points west of the first stop; each step is ~0.09 mi of longitude.
const startAt = (steps: number) => board.lon - 0.0105 * (steps / 6);
const plan = (steps: number) => [gtfsSchedule, board.lat, startAt(steps), alight.lat, alight.lon] as const;

describe("origin walk relaxation", () => {
  it("keeps the 0.5 mi limit when a trip fits inside it", () => {
    const strict = findTripPlanCandidates(...plan(3));
    expect(strict.length).toBeGreaterThan(0);
    expect(relaxDestWalkIfNeeded(...plan(3))).toEqual(strict);
  });

  it("allows a longer first walk only when nothing fits in 0.5 mi", () => {
    expect(findTripPlanCandidates(...plan(5))).toHaveLength(0);
    const relaxed = relaxDestWalkIfNeeded(...plan(5));
    expect(relaxed.length).toBeGreaterThan(0);
    for (const row of relaxed) {
      expect(row.walkToMeters).toBeLessThanOrEqual(TRIP_ORIGIN_WALK_RELAX_MILES * 1609.344);
    }
  });

  it("still returns nothing beyond 0.75 mi", () => {
    expect(relaxDestWalkIfNeeded(...plan(9))).toHaveLength(0);
  });
});
