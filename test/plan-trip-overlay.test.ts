import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ferryRouteColor } from "../config/multimodal-hubs.ts";
import { overlayTripFromScene, tripRideColor } from "../client/lib/plan-trip-overlay.ts";
import type { GtfsGeoBundle } from "../client/lib/types.ts";
import type { SceneTrip } from "../client/shell/scene.tsx";
import type { Trip } from "../shared/planner/types.ts";

const geo = JSON.parse(readFileSync("src/data/gtfs-geo-static.json", "utf8")) as GtfsGeoBundle;

function ferryTrip(): Trip {
  return {
    id: "SIF",
    leave: 0,
    arrive: 1,
    walkTo: 0,
    transferWalk: 0,
    walkFrom: 0,
    next: [],
    legs: [
      {
        from: {
          id: "sif:stgeorge",
          name: "St. George Ferry Terminal",
          lat: 40.644169,
          lon: -74.072201,
          mode: "ferry",
          region: "staten-island",
        },
        to: {
          id: "sif:whitehall",
          name: "Whitehall Ferry Terminal",
          lat: 40.70136,
          lon: -74.012666,
          mode: "ferry",
          region: "manhattan",
        },
        exit: 1,
        arrive: 1,
        departure: {
          key: "sif",
          at: 0,
          live: false,
          index: 0,
          profile: [0, 25],
          route: {
            id: "sif:SIF",
            mode: "ferry",
            name: "Staten Island Ferry",
            short: "SIF",
            color: "#FF8330",
            text: "#000000",
          },
          pattern: {
            id: 1,
            route: "sif:SIF",
            dir: "0",
            sign: "Whitehall",
            stops: ["sif:stgeorge", "sif:whitehall"],
            profiles: [[0, 25]],
            trips: [],
          },
        },
      },
    ],
  };
}

describe("tripRideColor", () => {
  it("uses the shared ferry route colors", () => {
    expect(tripRideColor("SIF", "ferry")).toBe(ferryRouteColor("SIF"));
    expect(tripRideColor("ER", "ferry")).toBe(ferryRouteColor("ER"));
  });
});

describe("overlayTripFromScene", () => {
  it("draws an SI Ferry ride from the geo bundle boat route", () => {
    const scene: SceneTrip = {
      id: "SIF",
      start: { lat: 40.6437, lon: -74.0736 },
      end: { lat: 40.7012, lon: -74.0132 },
      trip: ferryTrip(),
    };
    const overlay = overlayTripFromScene(scene, undefined, geo);
    expect(overlay.rides).toHaveLength(1);
    expect(overlay.rides[0].mode).toBe("ferry");
    expect(overlay.rides[0].dashed).toBe(true);
    expect(overlay.rides[0].color).toBe(ferryRouteColor("SIF"));
    expect(overlay.rides[0].rideLine?.length).toBeGreaterThan(2);
  });
});
