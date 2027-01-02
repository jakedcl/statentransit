import { describe, expect, it } from "vitest";
import {
  NEARBY_LOCATION_MOVE_METERS,
  nearbyLocationMovedEnough,
} from "../client/lib/nearby-location-move.ts";

const HOME = { lat: 40.6149, lon: -74.1345 };

describe("nearbyLocationMovedEnough", () => {
  it("treats the first fix as a real move", () => {
    expect(nearbyLocationMovedEnough(null, HOME)).toBe(true);
  });

  it("ignores GPS jitter of a few metres", () => {
    expect(
      nearbyLocationMovedEnough(HOME, { lat: HOME.lat + 0.00004, lon: HOME.lon + 0.00003 }),
    ).toBe(false);
  });

  it("refetches after a walk farther than the jitter threshold", () => {
    expect(NEARBY_LOCATION_MOVE_METERS).toBe(75);
    expect(
      nearbyLocationMovedEnough(HOME, { lat: 40.6189, lon: -74.1305 }),
    ).toBe(true);
  });
});
