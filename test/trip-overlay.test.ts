import { describe, expect, it } from "vitest";
import {
  tripFrameKey,
  tripOverlayBounds,
  tripRouteLabel,
  type OverlayTrip,
} from "../client/shell/trip-overlay.ts";

const trip: OverlayTrip = {
  id: "SIM33C",
  start: { lat: 40.741, lon: -73.9897 },
  end: { lat: 40.608772, lon: -74.153263 },
  rides: [
    {
      routeShortName: "SIM33C",
      mode: "bus",
      color: "#1f5fbf",
      dashed: false,
      boardLat: 40.741,
      boardLon: -73.9897,
      alightLat: 40.608772,
      alightLon: -74.153263,
      boardStopName: "E 23 St / Broadway",
      alightStopName: "Victory Blvd / Willowbrook Park",
    },
  ],
};

describe("tripFrameKey", () => {
  it("stays the same when a refresh only changes the board stop", () => {
    const refreshed: OverlayTrip = {
      ...trip,
      rides: [{ ...trip.rides[0], boardLat: 40.74, boardLon: -73.99 }],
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
      rides: [
        {
          ...trip.rides[0],
          rideLine: [
            [-73.9897, 40.741],
            [-74.02, 40.7],
            [-74.153263, 40.608772],
          ],
        },
      ],
    });
    expect(bounds).toEqual([
      [-74.153263, 40.608772],
      [-73.9897, 40.741],
    ]);
  });

  it("covers a ferry ride that leaves the start-end box", () => {
    const bounds = tripOverlayBounds({
      id: "SIF",
      start: { lat: 40.6437, lon: -74.0736 },
      end: { lat: 40.7012, lon: -74.0132 },
      rides: [
        {
          routeShortName: "SIF",
          mode: "ferry",
          color: "#FF8330",
          dashed: true,
          boardLat: 40.6437,
          boardLon: -74.0736,
          alightLat: 40.7012,
          alightLon: -74.0132,
          boardStopName: "St. George",
          alightStopName: "Whitehall",
          rideLine: [
            [-74.0736, 40.6437],
            [-74.05, 40.67],
            [-74.0132, 40.7012],
          ],
        },
      ],
    });
    expect(bounds).toEqual([
      [-74.0736, 40.6437],
      [-74.0132, 40.7012],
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
