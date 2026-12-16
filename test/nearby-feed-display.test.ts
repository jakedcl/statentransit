import { describe, expect, it } from "vitest";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { boardStopsSource } from "../config/stop-route-service";
import { prepareNearbyArrivalsDisplay } from "../client/lib/nearby-feed-display";
import type { NearbySimStop, StopMonitoringPayload } from "../client/lib/types";

function stop(
  stopId: string,
  distanceMeters: number,
): NearbySimStop {
  return {
    stopId,
    distanceMeters,
    lat: 40.61,
    lon: -74.13,
    stopName: stopId,
    directionLabel: "Test",
  };
}

describe("prepareNearbyArrivalsDisplay", () => {
  it("merges shared-line arrivals onto the nearest stop in the nearby feed only", () => {
    const board = boardStopsSource(gtfsSchedule);
    const nearId = board.SIM34["0"][0]!;
    const farId = board.SIM34["0"].find((id) => id !== nearId)!;
    const farOnlyRoute = Object.entries(board).find(
      ([route, dirs]) =>
        route !== "SIM34" &&
        dirs["0"]?.includes(farId) &&
        !dirs["0"]?.includes(nearId),
    )?.[0];

    const monitoring: Partial<Record<string, StopMonitoringPayload | null>> = {
      [nearId]: {
        arrivals: [{ routeShortName: "SIM34", vehicleRef: "near-bus" }],
        asOf: null,
      },
      [farId]: {
        arrivals: [
          { routeShortName: "SIM34", vehicleRef: "far-bus" },
          ...(farOnlyRoute
            ? [{ routeShortName: farOnlyRoute, vehicleRef: "unique" }]
            : []),
        ],
        asOf: null,
      },
    };

    const display = prepareNearbyArrivalsDisplay(
      [stop(nearId, 40), stop(farId, 200)],
      monitoring,
      "all",
      gtfsSchedule,
    );
    const nearRows = display.monitoring[nearId]?.arrivals ?? [];
    expect(nearRows.filter((a) => a.routeShortName === "SIM34").length).toBe(2);
    if (farOnlyRoute) {
      const farRows = display.monitoring[farId]?.arrivals ?? [];
      expect(farRows.every((a) => a.routeShortName !== "SIM34")).toBe(true);
      expect(farRows.some((a) => a.routeShortName === farOnlyRoute)).toBe(true);
    }
  });

  it("does not mutate the input monitoring object", () => {
    const row: StopMonitoringPayload = {
      arrivals: [{ routeShortName: "SIM7", vehicleRef: "x" }],
      asOf: null,
    };
    const board = boardStopsSource(gtfsSchedule);
    const stopId = board.SIM7["0"][0]!;
    const snapshot = structuredClone(row);
    prepareNearbyArrivalsDisplay([stop(stopId, 1)], { [stopId]: row }, "all", gtfsSchedule);
    expect(row).toEqual(snapshot);
  });
});