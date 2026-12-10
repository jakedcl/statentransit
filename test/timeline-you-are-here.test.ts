import { describe, expect, it } from "vitest";
import { closestBoardableStopIndex } from "../client/lib/timeline-you-are-here.ts";
describe("closestBoardableStopIndex", () => {
  const direction = {
    directionId: 0,
    directionLabel: "To Manhattan",
    stops: [
      { stopId: "near", name: "Near Me", lat: 40.61, lon: -74.13, dropOffOnly: false },
      { stopId: "far", name: "Far Away", lat: 40.75, lon: -74.0, dropOffOnly: false },
    ],
  };

  it("picks the nearest boardable stop within 1.5 mi", () => {
    expect(
      closestBoardableStopIndex(direction, "SIM1", null, {
        lat: 40.6105,
        lon: -74.1305,
      }),
    ).toBe(0);
  });

  it("returns null when the rider is too far or location is off", () => {
    expect(closestBoardableStopIndex(direction, "SIM1", null, null)).toBeNull();
    expect(
      closestBoardableStopIndex(direction, "SIM1", null, {
        lat: 40.9,
        lon: -73.9,
      }),
    ).toBeNull();
  });
});