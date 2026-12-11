import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ARRIVALS_NEAR_MILES, commuteFromPosition } from "../config/arrivals";
import {
  findDowntownHub,
  LOWER_MANHATTAN_BOUNDS,
  statenIslandBoundBoardStops,
} from "../config/downtown-hub";
import { DOWNTOWN_HUB } from "../config/downtown-hub.data";
import { haversineMeters, METERS_PER_MILE } from "../config/geo";

const schedule = JSON.parse(readFileSync("src/data/gtfs-schedule.json", "utf8"));

describe("downtown hub", () => {
  it("matches what the committed GTFS data produces (run npm run gtfs:hub if not)", () => {
    expect(findDowntownHub(schedule)).toEqual(DOWNTOWN_HUB);
  });

  it("uses the Nearby radius and sits in lower Manhattan", () => {
    expect(DOWNTOWN_HUB.radiusMiles).toBe(ARRIVALS_NEAR_MILES);
    const b = LOWER_MANHATTAN_BOUNDS;
    expect(DOWNTOWN_HUB.lat).toBeGreaterThanOrEqual(b.latMin);
    expect(DOWNTOWN_HUB.lat).toBeLessThanOrEqual(b.latMax);
    expect(DOWNTOWN_HUB.lon).toBeGreaterThanOrEqual(b.lonMin);
    expect(DOWNTOWN_HUB.lon).toBeLessThanOrEqual(b.lonMax);
    // Off Staten Island, so Nearby looks for Staten Island-bound buses there.
    expect(commuteFromPosition(DOWNTOWN_HUB.lat, DOWNTOWN_HUB.lon)).toBe("from_city");
  });

  it("covers exactly the routes with a Staten Island-bound boarding stop in range", () => {
    const radius = ARRIVALS_NEAR_MILES * METERS_PER_MILE;
    const inRange: string[] = [];
    for (const [route, stops] of statenIslandBoundBoardStops(schedule)) {
      const near = stops.some(
        (s) => haversineMeters(DOWNTOWN_HUB.lat, DOWNTOWN_HUB.lon, s.lat, s.lon) <= radius,
      );
      if (near) inRange.push(route);
    }
    expect(new Set(inRange)).toEqual(new Set(DOWNTOWN_HUB.routes));
    expect(DOWNTOWN_HUB.routes.length).toBeGreaterThanOrEqual(10);
  });

  it("no point in lower Manhattan covers more routes", () => {
    const coarse = findDowntownHub(schedule, LOWER_MANHATTAN_BOUNDS, 0.001);
    expect(coarse!.routes.length).toBeLessThanOrEqual(DOWNTOWN_HUB.routes.length);
  });
});
