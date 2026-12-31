import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { haversineMeters } from "../config/geo";
import { FERRY_NEAR_METERS, SIFERRY_TERMINALS } from "../config/multimodal-hubs";
import {
  ALSO_NEARBY_LIMIT,
  busesNearFerry,
  ferriesNearBusStop,
  stopCoordsKnown,
  walkingDirectionsUrl,
} from "../config/nearby-other-modes";
import type { NearbyStopsBundle } from "../config/nearby-sim-stops";

const geo = JSON.parse(readFileSync("src/data/gtfs-geo-static.json", "utf8")) as NearbyStopsBundle;
const stGeorge = SIFERRY_TERMINALS.find((terminal) => terminal.stopId === "sif:stgeorge")!;
const ramp = geo.stops["805016"]!;
const midIsland = geo.stops["200535"]!;

describe("stop page links", () => {
  it("hides directions until coordinates are known", () => {
    expect(stopCoordsKnown(0, 0)).toBe(false);
    expect(stopCoordsKnown(undefined, undefined)).toBe(false);
    expect(stopCoordsKnown(ramp.lat, ramp.lon)).toBe(true);
    expect(walkingDirectionsUrl(ramp.lat, ramp.lon)).toBe(
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${ramp.lat},${ramp.lon}`)}&travelmode=walking`,
    );
  });

  it("lists the St. George ferry from a nearby bus stop and nothing from mid-island", () => {
    const near = ferriesNearBusStop(ramp.lat, ramp.lon);
    expect(near.some((place) => place.stopId === "sif:stgeorge")).toBe(true);
    expect(near.length).toBeLessThanOrEqual(ALSO_NEARBY_LIMIT);
    for (const place of near) {
      expect(place.distanceMeters).toBeLessThanOrEqual(FERRY_NEAR_METERS);
      expect(place.walkMinutes).toBeGreaterThan(0);
    }
    expect(ferriesNearBusStop(midIsland.lat, midIsland.lon)).toEqual([]);
    expect(ferriesNearBusStop(0, 0)).toEqual([]);
  });

  it("lists the closest bus stops from the ferry and drops anything past 0.4 mi", () => {
    const buses = busesNearFerry(geo, stGeorge.lat, stGeorge.lon);
    expect(buses.length).toBeGreaterThan(0);
    expect(buses.length).toBeLessThanOrEqual(ALSO_NEARBY_LIMIT);
    expect(buses[0]?.stopId).toBe("805016");
    for (let i = 1; i < buses.length; i++) {
      expect(buses[i]!.distanceMeters).toBeGreaterThanOrEqual(buses[i - 1]!.distanceMeters);
    }
    for (const stop of buses) {
      expect(haversineMeters(stGeorge.lat, stGeorge.lon, stop.lat, stop.lon)).toBeLessThanOrEqual(
        FERRY_NEAR_METERS + 1,
      );
    }
    expect(busesNearFerry(geo, midIsland.lat, midIsland.lon).every((stop) => stop.distanceMeters <= FERRY_NEAR_METERS)).toBe(
      true,
    );
    expect(busesNearFerry(null, stGeorge.lat, stGeorge.lon)).toEqual([]);
  });
});
