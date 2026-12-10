import { describe, expect, it } from "vitest";
import {
  BUS_MARKER_HIT_PX,
  BUS_MARKER_LABEL_RATIO,
  BUS_MARKER_LOW_ZOOM_MIN_SCALE,
  BUS_MARKER_LOW_ZOOM_RAMP_START,
  BUS_MARKER_VISUAL_PX,
  busMarkerLabelFitsDisc,
  busMarkerLowZoomScale,
  busMarkerZoomScale,
} from "../config/bus-marker";
import { routeMarkerLabelParts } from "../config/route-marker-label";
import { layoutBusOverlaps } from "../client/lib/bus-marker-overlap";
import type { CompactNetworkVehicle } from "../client/lib/types";

describe("bus-marker sizing", () => {
  it("keeps a 32px hit target and smaller visual disc", () => {
    expect(BUS_MARKER_HIT_PX).toBe(32);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeGreaterThanOrEqual(0.6);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeLessThanOrEqual(0.72);
  });

  it("shrinks discs at island zoom and reaches full size by z15", () => {
    expect(busMarkerLowZoomScale(10)).toBe(BUS_MARKER_LOW_ZOOM_MIN_SCALE);
    expect(busMarkerLowZoomScale(BUS_MARKER_LOW_ZOOM_RAMP_START)).toBe(
      BUS_MARKER_LOW_ZOOM_MIN_SCALE,
    );
    expect(busMarkerLowZoomScale(15)).toBe(1);
    expect(busMarkerZoomScale(11)).toBeLessThan(busMarkerZoomScale(15));
  });

  it("keeps double-digit ratio slightly below single-digit", () => {
    expect(BUS_MARKER_LABEL_RATIO.double).toBeLessThan(BUS_MARKER_LABEL_RATIO.single);
    expect(BUS_MARKER_LABEL_RATIO.double / BUS_MARKER_LABEL_RATIO.single).toBeGreaterThan(
      0.85,
    );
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

describe("layoutBusOverlaps", () => {
  const v = (id: string, lat: number, lon: number): CompactNetworkVehicle => ({
    id,
    route: "SIM1",
    lat,
    lon,
    directionId: 0,
    direction: "Midtown",
    occupancy: null,
  });

  it("fans stacked buses so each disc stays partly visible", () => {
    const a = v("a", 40.6, -74.1);
    const b = v("b", 40.60001, -74.10001);
    const layouts = layoutBusOverlaps([a, b], () => false, null);
    const la = layouts.get("a")!;
    const lb = layouts.get("b")!;
    expect(la.offsetX !== 0 || la.offsetY !== 0).toBe(true);
    expect(lb.offsetX !== 0 || lb.offsetY !== 0).toBe(true);
    expect(lb.zIndex).toBeGreaterThanOrEqual(la.zIndex);
  });
});