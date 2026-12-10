import { describe, expect, it } from "vitest";
import {
  BUS_MARKER_HIT_PX,
  BUS_MARKER_VISUAL_PX,
  busMarkerZoomScale,
} from "../config/bus-marker";
import { layoutBusOverlaps } from "../client/lib/bus-marker-overlap";
import type { CompactNetworkVehicle } from "../client/lib/types";

describe("bus-marker sizing", () => {
  it("keeps a 32px hit target and smaller visual disc", () => {
    expect(BUS_MARKER_HIT_PX).toBe(32);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeGreaterThanOrEqual(0.6);
    expect(BUS_MARKER_VISUAL_PX / BUS_MARKER_HIT_PX).toBeLessThanOrEqual(0.72);
  });

  it("scales slightly with zoom", () => {
    expect(busMarkerZoomScale(9)).toBeLessThan(busMarkerZoomScale(16));
    expect(busMarkerZoomScale(12)).toBeGreaterThan(0.95);
    expect(busMarkerZoomScale(12)).toBeLessThan(1.05);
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