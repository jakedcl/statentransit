import { describe, expect, it } from "vitest";
import {
  tripFrameKey,
  tripOverlayBounds,
  tripRouteLabel,
  type OverlayTrip,
} from "../client/shell/trip-overlay.ts";

const trip: OverlayTrip = {
  id: "SIM33C",
  routeShortName: "SIM33C",
  boardLat: 40.741,
  boardLon: -73.9897,
  alightLat: 40.608772,
  alightLon: -74.153263,
  boardStopName: "E 23 St / Broadway",
  alightStopName: "Victory Blvd / Willowbrook Park",
  start: { lat: 40.741, lon: -73.9897 },
  end: { lat: 40.608772, lon: -74.153263 },
};

describe("tripFrameKey", () => {
  it("stays the same when a refresh only changes the board stop", () => {
    const refreshed: OverlayTrip = {
      ...trip,
      boardLat: 40.74,
      boardLon: -73.99,
    };
    expect(tripFrameKey(refreshed)).toBe(tripFrameKey(trip));
  });

  it("changes when start, end or trip changes", () => {
    expect(tripFrameKey({ ...trip, start: { lat: 40.75, lon: -73.98 } })).not.toBe(
      tripFrameKey(trip),
    );
    expect(tripFrameKey({ ...trip, end: { lat: 40.61, lon: -74.15 } })).not.toBe(
      tripFrameKey(trip),
    );
    expect(tripFrameKey({ ...trip, id: "SIM31" })).not.toBe(tripFrameKey(trip));
  });
});

describe("tripOverlayBounds", () => {
  it("covers start, end and the ride line", () => {
    const bounds = tripOverlayBounds({
      ...trip,
      rideLine: [
        [-73.9897, 40.741],
        [-74.02, 40.7],
        [-74.153263, 40.608772],
      ],
    });
    expect(bounds).toEqual([
      [-74.153263, 40.608772],
      [-73.9897, 40.741],
    ]);
  });
});

describe("tripRouteLabel", () => {
  it("keeps a single ride as the bare short name", () => {
    expect(tripRouteLabel(["SIM33C"])).toBe("SIM33C");
  });

  it("joins several rides with +", () => {
    expect(tripRouteLabel(["SIM33C", "SIM31"])).toBe("SIM33C+SIM31");
  });
});
