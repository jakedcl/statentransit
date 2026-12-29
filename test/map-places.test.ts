import { describe, expect, it } from "vitest";
import { MAP_DESTINATIONS, MAP_PASSING_PLACES } from "../config/map-places";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

type Stop = { name: string; lat: number; lon: number };
const stops = gtfsSchedule.stops as Record<string, Stop>;

function meters([lat, lon]: readonly [number, number], stop: Stop): number {
  return Math.hypot((lat - stop.lat) * 111_000, (lon - stop.lon) * 84_400);
}

function lastStopsByRoute(): { route: string; stop: Stop }[] {
  return Object.entries(gtfsSchedule.routeDirectionPatterns ?? {}).flatMap(([route, directions]) =>
    Object.values(directions).flatMap((patterns) =>
      patterns.flatMap(({ stopIds }) => {
        const id = stopIds.at(-1);
        return id && stops[id] ? [{ route, stop: stops[id] }] : [];
      }),
    ),
  );
}

describe("map places", () => {
  it("covers the last stop of every route", () => {
    const ends = lastStopsByRoute();
    expect(ends.length).toBeGreaterThan(40);
    const known = MAP_DESTINATIONS.flatMap((d) => d.lastStops);
    const missing = ends
      .filter(({ stop }) => !known.some((at) => meters(at, stop) < 250))
      .map(({ route, stop }) => `${route}: ${stop.name}`);
    expect(missing).toEqual([]);
  });

  it("marks only real last stops", () => {
    const ends = lastStopsByRoute();
    for (const d of MAP_DESTINATIONS) {
      for (const at of d.lastStops) {
        expect(ends.some(({ stop }) => meters(at, stop) < 250), `${d.name} ${at}`).toBe(true);
      }
    }
  });

  it("names neighborhoods only where buses stop", () => {
    for (const place of MAP_PASSING_PLACES) {
      const nearest = Math.min(...Object.values(stops).map((s) => meters(place.at, s)));
      expect(nearest, place.name).toBeLessThan(1000);
    }
  });
});
