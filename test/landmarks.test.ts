import { describe, expect, it } from "vitest";
import { mergeTripSuggestions } from "../client/lib/trip-suggestions.ts";
import gtfs from "../src/data/gtfs-schedule.json" with { type: "json" };
import { LANDMARKS, matchLandmarks } from "../config/landmarks.ts";
import { isInSimServiceArea } from "../config/sim-service-area.ts";
import {
  findNearestScopedStopToPoint,
  landmarkMaxWalkMeters,
} from "../config/trip-planner.ts";

const names = (q: string) => matchLandmarks(q).map((place) => place.name);

describe("landmarks", () => {
  it("matches a name or nickname from its start, ignoring case", () => {
    expect(names("union sq")).toEqual(["Union Square, Manhattan"]);
    expect(names("WTC")).toEqual(["World Trade Center, Manhattan"]);
    expect(names("square")).toEqual([]);
    expect(names("un")).toEqual([]);
  });

  it("are all inside the area the buses serve", () => {
    for (const { name, lat, lon } of LANDMARKS) expect(isInSimServiceArea(lat, lon), name).toBe(true);
  });

  it("each has a SIM stop within trip-planner walking distance", () => {
    const maxWalk = landmarkMaxWalkMeters();
    for (const { name, lat, lon } of LANDMARKS) {
      const nearest = findNearestScopedStopToPoint(gtfs, lat, lon);
      expect(nearest, name).not.toBeNull();
      expect(nearest!.distanceMeters, name).toBeLessThanOrEqual(maxWalk);
    }
  });

  it("come before house numbers on the same square", () => {
    const items = mergeTripSuggestions(
      "union square",
      [],
      [{ label: "35 UNION SQUARE, New York, NY, USA", lat: 40.7363, lon: -73.9905, layer: "venue" }],
      6,
      { field: "end", origin: { lat: 40.61, lon: -74.12 } },
    );
    expect(items.map((item) => (item.kind === "address" ? item.label : item.name))).toEqual([
      "Union Square, Manhattan",
      "35 UNION SQUARE, New York, NY, USA",
    ]);
  });
});
