import { describe, expect, it } from "vitest";
import {
  filterArrivalsForRouteOwners,
  filterMonitoringForDisplay,
  routeOwnerStopIds,
  stopHasOwnedRoutes,
} from "../config/nearby-display-dedupe";

const boardStops = {
  SIM1: { "0": ["near", "far"], "1": [] },
  SIM34: { "0": ["near", "far"], "1": [] },
  SIM35: { "0": ["far"], "1": [] },
  SIM7: { "0": ["near", "far"], "1": [] },
  SIM33: { "0": ["near", "far"], "1": [] },
  SIM9: { "0": ["a", "b"], "1": [] },
  SIM22: { "0": ["manhattan-a", "staten-a"], "1": ["manhattan-b", "staten-b"] },
} as const;

describe("nearby display dedupe", () => {
  it("assigns each route to the closest stop that boards it", () => {
    const owners = routeOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 100 },
        { stopId: "far", distanceMeters: 250 },
      ],
      0,
      boardStops,
    );
    expect(owners.get("SIM1")).toBe("near");
    expect(owners.get("SIM34")).toBe("near");
    expect(owners.get("SIM35")).toBe("far");
  });

  it("drops a farther stop when every route it boards is owned by a closer stop", () => {
    const { stops } = filterMonitoringForDisplay(
      [
        { stopId: "near", distanceMeters: 100 },
        { stopId: "far", distanceMeters: 250 },
      ],
      {},
      0,
      {
        SIM33: boardStops.SIM33,
        SIM7: boardStops.SIM7,
      },
    );
    expect(stops.map((s) => s.stopId)).toEqual(["near"]);
  });

  it("keeps a farther stop when it boards a route the closer stop lacks", () => {
    const { stops } = filterMonitoringForDisplay(
      [
        { stopId: "near", distanceMeters: 100 },
        { stopId: "far", distanceMeters: 250 },
      ],
      {},
      0,
      {
        SIM1: { "0": ["near"], "1": [] },
        SIM34: { "0": ["near", "far"], "1": [] },
        SIM35: { "0": ["far"], "1": [] },
      },
    );
    expect(stops.map((s) => s.stopId)).toEqual(["near", "far"]);
    expect(
      stopHasOwnedRoutes("far", 0, boardStops, routeOwnerStopIds(
        [
          { stopId: "near", distanceMeters: 100 },
          { stopId: "far", distanceMeters: 250 },
        ],
        0,
        {
          SIM1: { "0": ["near"], "1": [] },
          SIM34: { "0": ["near", "far"], "1": [] },
          SIM35: { "0": ["far"], "1": [] },
        },
      )),
    ).toBe(true);
  });

  it("filterArrivalsForRouteOwners keeps only rows for routes owned by the stop", () => {
    const owners = routeOwnerStopIds(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      0,
      {
        SIM1: { "0": ["near"], "1": [] },
        SIM34: { "0": ["near", "far"], "1": [] },
        SIM35: { "0": ["far"], "1": [] },
      },
    );
    const farRows = filterArrivalsForRouteOwners(
      [
        { routeShortName: "SIM34", vehicleRef: "bus-2" },
        { routeShortName: "SIM35", vehicleRef: "bus-z" },
      ],
      "far",
      owners,
    );
    expect(farRows.map((a) => a.routeShortName)).toEqual(["SIM35"]);
  });

  it("deduplicates route ownership independently per direction", () => {
    const owners0 = routeOwnerStopIds(
      [
        { stopId: "manhattan-a", distanceMeters: 10 },
        { stopId: "staten-a", distanceMeters: 20 },
      ],
      0,
      boardStops,
    );
    const owners1 = routeOwnerStopIds(
      [
        { stopId: "manhattan-b", distanceMeters: 15 },
        { stopId: "staten-b", distanceMeters: 5 },
      ],
      1,
      boardStops,
    );
    expect(owners0.get("SIM22")).toBe("manhattan-a");
    expect(owners1.get("SIM22")).toBe("staten-b");
  });

  it("uses GTFS board lists for ownership before live monitoring loads", () => {
    const { stops, monitoring } = filterMonitoringForDisplay(
      [
        { stopId: "a", distanceMeters: 10 },
        { stopId: "b", distanceMeters: 20 },
      ],
      { a: null, b: { arrivals: [] } },
      0,
      {
        SIM7: { "0": ["a"], "1": [] },
        SIM9: { "0": ["a", "b"], "1": [] },
        SIM35: { "0": ["b"], "1": [] },
      },
    );
    expect(stops.map((s) => s.stopId)).toEqual(["a", "b"]);
    expect(monitoring.b).toEqual({ arrivals: [] });
  });

  it("aggregates overlapping-route arrivals onto the nearest stop via filterMonitoringForDisplay", () => {
    const { stops, monitoring } = filterMonitoringForDisplay(
      [
        { stopId: "near", distanceMeters: 10 },
        { stopId: "far", distanceMeters: 200 },
      ],
      {
        near: {
          arrivals: [
            { routeShortName: "SIM1", vehicleRef: "v1", trackingState: "live" },
            { routeShortName: "SIM34", vehicleRef: "v2", trackingState: "live" },
          ],
        },
        far: {
          arrivals: [
            { routeShortName: "SIM34", vehicleRef: "v3", trackingState: "live" },
            {
              routeShortName: "SIM34",
              tripId: "t1",
              trackingState: "scheduled",
            },
            { routeShortName: "SIM35", vehicleRef: "v4", trackingState: "live" },
          ],
        },
      },
      0,
      {
        SIM1: { "0": ["near"], "1": [] },
        SIM34: { "0": ["near", "far"], "1": [] },
        SIM35: { "0": ["far"], "1": [] },
      },
    );
    expect(stops.map((s) => s.stopId)).toEqual(["near", "far"]);
    expect(monitoring.near!.arrivals.map((a) => a.routeShortName).sort()).toEqual(
      ["SIM1", "SIM34", "SIM34", "SIM34"],
    );
    expect(monitoring.far!.arrivals.map((a) => a.routeShortName)).toEqual([
      "SIM35",
    ]);
  });
});