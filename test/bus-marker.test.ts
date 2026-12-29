import { describe, expect, it } from "vitest";
import {
  BUS_MARKER_HIT_PX,
  BUS_MARKER_LABEL_RATIO,
  BUS_MARKER_LOW_ZOOM_MIN_SCALE,
  BUS_MARKER_LOW_ZOOM_RAMP_START,
  BUS_MARKER_VISUAL_PX,
  busMarkerLabelFitsDisc,
  busMarkerLowZoomScale,
  busMarkerVisualPx,
  busMarkerZoomScale,
} from "../config/bus-marker";
import {
  BUS_MARKER_POSITION_OFFSET_PX,
  busMarkerScreenCenterMatchesProject,
} from "../client/lib/bus-marker-anchor";
import {
  BUS_MARKER_Z_INDEX_MAX,
  USER_LOCATION_MARKER_Z_INDEX,
  busMarkerZIndex,
  sortBusesByMarkerZIndex,
} from "../client/lib/bus-marker-z-order";
import { routeMarkerLabelParts } from "../config/route-marker-label";
import type { CompactNetworkVehicle } from "../client/lib/types";

describe("bus-marker sizing", () => {
  it("keeps a 44px hit target and smaller visual disc", () => {
    expect(BUS_MARKER_HIT_PX).toBe(44);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeGreaterThanOrEqual(0.6);
    expect(BUS_MARKER_VISUAL_PX).toBe(29);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeLessThanOrEqual(0.78);
  });

  it("shrinks discs at island zoom and reaches full size by z15", () => {
    expect(busMarkerLowZoomScale(10)).toBe(BUS_MARKER_LOW_ZOOM_MIN_SCALE);
    expect(busMarkerLowZoomScale(BUS_MARKER_LOW_ZOOM_RAMP_START)).toBe(
      BUS_MARKER_LOW_ZOOM_MIN_SCALE,
    );
    expect(busMarkerLowZoomScale(15)).toBe(1);
    expect(busMarkerZoomScale(11)).toBeLessThan(busMarkerZoomScale(15));
  });

  it("keeps buses small island-wide but readable from z12", () => {
    expect(busMarkerVisualPx(10)).toBeLessThanOrEqual(18);
    expect(busMarkerVisualPx(12)).toBeGreaterThanOrEqual(26);
  });

  it("keeps double-digit ratio slightly below single-digit", () => {
    expect(BUS_MARKER_LABEL_RATIO.double).toBeLessThan(BUS_MARKER_LABEL_RATIO.single);
    expect(BUS_MARKER_LABEL_RATIO.double / BUS_MARKER_LABEL_RATIO.single).toBeGreaterThan(
      0.8,
    );
  });
});

describe("bus-marker anchor", () => {
  it("uses zero pixel offset from projected coordinates", () => {
    expect(BUS_MARKER_POSITION_OFFSET_PX).toEqual({ x: 0, y: 0 });
    const project = { x: 120.5, y: 88.25 };
    expect(busMarkerScreenCenterMatchesProject(project, { x: 120.5, y: 88.25 })).toBe(true);
    expect(busMarkerScreenCenterMatchesProject(project, { x: 130, y: 88.25 })).toBe(false);
  });
});

describe("bus-marker label fit", () => {
  const zLevels = [9, 12, 15, 17];

  it("fits 3-character C routes (33C) with suffix typography", () => {
    const parts = routeMarkerLabelParts("33C");
    expect(parts).toEqual({ body: "33", suffix: "C" });
    for (const zoom of zLevels) {
      expect(
        busMarkerLabelFitsDisc(zoom, parts.body, parts.suffix, "double"),
      ).toBe(true);
    }
  });

  it("fits other C and X express suffix labels", () => {
    for (const label of ["1C", "3C", "4C", "4X", "8X"] as const) {
      const parts = routeMarkerLabelParts(label);
      expect(parts.suffix).toBeTruthy();
      const tier = parts.body.length === 1 ? "single" : "double";
      for (const zoom of zLevels) {
        expect(busMarkerLabelFitsDisc(zoom, parts.body, parts.suffix, tier)).toBe(
          true,
        );
      }
    }
  });

  it("fits double-digit plain routes with a slight shrink", () => {
    for (const label of ["22", "34", "35"] as const) {
      for (const zoom of zLevels) {
        expect(busMarkerLabelFitsDisc(zoom, label, null, "double")).toBe(true);
      }
    }
  });
});

describe("bus-marker z-order", () => {
  it("keeps the user location dot above the highest bus marker layer", () => {
    expect(USER_LOCATION_MARKER_Z_INDEX).toBeGreaterThan(BUS_MARKER_Z_INDEX_MAX);
    const selected = {
      id: "sel",
      route: "SIM1",
      lineRef: "SIM1",
      lat: 40.6,
      lon: -74.1,
      directionId: 0 as const,
      direction: "Midtown",
      bearing: null,
      occupancy: null,
      nextStopId: null,
    };
    const topBus = busMarkerZIndex(selected, {
      selectedBusId: "sel",
      isIdle: () => false,
      isFavoriteRoute: () => true,
    }, 99_999);
    expect(topBus).toBeLessThanOrEqual(BUS_MARKER_Z_INDEX_MAX);
    expect(USER_LOCATION_MARKER_Z_INDEX).toBeGreaterThan(topBus);
  });

  const v = (id: string, route: string): CompactNetworkVehicle => ({
    id,
    route,
    lineRef: route,
    lat: 40.6,
    lon: -74.1,
    directionId: 0,
    direction: "Midtown",
    bearing: null,
    occupancy: null,
    nextStopId: null,
  });

  it("stacks running and favorite buses above idle without moving position", () => {
    const idle = v("idle", "SIM26");
    const run = v("run", "SIM1");
    const fav = v("fav", "SIM3C");
    const input = {
      selectedBusId: null,
      isIdle: (route: string) => route === "SIM26",
      isFavoriteRoute: (route: string) => route === "SIM3C",
    };
    expect(busMarkerZIndex(idle, input, 0)).toBeLessThan(busMarkerZIndex(run, input, 1));
    expect(busMarkerZIndex(run, input, 1)).toBeLessThan(busMarkerZIndex(fav, input, 2));
    const order = sortBusesByMarkerZIndex([fav, idle, run], input);
    expect(order.map((b) => b.id)).toEqual(["idle", "run", "fav"]);
  });
});