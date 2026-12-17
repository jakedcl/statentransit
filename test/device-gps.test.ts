import { describe, expect, it } from "vitest";
import {
  accuracyCirclePolygon,
  deviceGpsFromCoords,
  shouldShowGpsAccuracyCircle,
} from "../client/lib/device-gps.ts";

describe("device GPS helpers", () => {
  it("returns null for a fix outside the SIM corridor", () => {
    expect(
      deviceGpsFromCoords({
        latitude: 41.8781,
        longitude: -87.6298,
        accuracy: 25,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      } as GeolocationCoordinates),
    ).toBeNull();
  });

  it("parses an in-area fix with heading", () => {
    const fix = deviceGpsFromCoords({
      latitude: 40.6149,
      longitude: -74.1345,
      accuracy: 25,
      altitude: null,
      altitudeAccuracy: null,
      heading: 90,
      speed: null,
    } as GeolocationCoordinates);
    expect(fix).toMatchObject({
      lat: 40.6149,
      lon: -74.1345,
      accuracyMeters: 25,
      heading: 90,
    });
  });

  it("hides accuracy rings outside sensible bounds", () => {
    expect(shouldShowGpsAccuracyCircle(3)).toBe(false);
    expect(shouldShowGpsAccuracyCircle(40)).toBe(true);
    expect(shouldShowGpsAccuracyCircle(9_000)).toBe(false);
  });

  it("builds a closed accuracy polygon", () => {
    const poly = accuracyCirclePolygon(-74.1345, 40.6149, 50, 8);
    const ring = poly.geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.length).toBeGreaterThan(4);
  });
});