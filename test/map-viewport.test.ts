import { describe, expect, it } from "vitest";
import {
  NETWORK_MAP_PAN_BOUNDS,
  NETWORK_MAP_ROUTE_BOUNDS,
} from "../config/network-map-bounds.generated.ts";
import {
  NETWORK_MAP_INITIAL_BOUNDS,
  NETWORK_MAP_MAX_BOUNDS,
} from "../config/network-map.ts";
import {
  panBoundsAroundView,
  addPaddingMargin,
  boundsLngLatAroundPoint,
  paddingFromObstacles,
  tripFitPadding,
  tripMinZoomAfterFit,
  TRIP_FIT_MARGIN_PX,
  type ScreenRect,
} from "../client/lib/map-viewport.ts";
import { networkMapMaxBoundsLngLat } from "../client/lib/network-map-maplibre.ts";

const map: ScreenRect = { top: 0, left: 0, right: 390, bottom: 844 };

describe("paddingFromObstacles", () => {
  it("reserves the bottom sheet on mobile", () => {
    const sheet: ScreenRect = { top: 444, left: 0, right: 390, bottom: 844 };
    expect(paddingFromObstacles(map, [sheet])).toEqual({
      top: 0,
      right: 0,
      bottom: 400,
      left: 0,
    });
  });

  it("reserves the desktop sidebar on the left", () => {
    const desktopMap: ScreenRect = { top: 0, left: 0, right: 1280, bottom: 800 };
    const sidebar: ScreenRect = { top: 0, left: 0, right: 400, bottom: 800 };
    expect(paddingFromObstacles(desktopMap, [sidebar])).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 400,
    });
  });

  it("reserves the floating bar and right control column", () => {
    const bar: ScreenRect = { top: 8, left: 12, right: 378, bottom: 56 };
    const controls: ScreenRect = { top: 64, left: 342, right: 390, bottom: 280 };
    const padding = paddingFromObstacles(map, [bar, controls]);
    expect(padding.top).toBeGreaterThanOrEqual(56);
    expect(padding.right).toBeGreaterThanOrEqual(48);
  });

  it("layers popover below the bar adds top padding", () => {
    const bar: ScreenRect = { top: 8, left: 12, right: 378, bottom: 56 };
    const layers: ScreenRect = { top: 64, left: 12, right: 350, bottom: 340 };
    const padding = paddingFromObstacles(map, [bar, layers]);
    expect(padding.top).toBeGreaterThanOrEqual(340);
  });
});

describe("addPaddingMargin", () => {
  it("adds the same margin on every side", () => {
    expect(addPaddingMargin({ top: 10, right: 20, bottom: 30, left: 40 }, 8)).toEqual({
      top: 18,
      right: 28,
      bottom: 38,
      left: 48,
    });
  });
});

describe("trip camera fit", () => {
  it("adds only the trip margin; sheet padding stays on the camera", () => {
    expect(tripFitPadding()).toEqual({
      top: TRIP_FIT_MARGIN_PX,
      right: TRIP_FIT_MARGIN_PX,
      bottom: TRIP_FIT_MARGIN_PX,
      left: TRIP_FIT_MARGIN_PX,
    });
  });

  it("does not snap min zoom up past the fitted trip", () => {
    expect(tripMinZoomAfterFit(11.4, 10.2)).toBe(10.2);
    expect(tripMinZoomAfterFit(10, 12.5)).toBe(10);
  });
});

describe("boundsLngLatAroundPoint", () => {
  it("builds a square around a hub in lng/lat order", () => {
    const [[west, south], [east, north]] = boundsLngLatAroundPoint(40.712, -74.0082, 0.75);
    expect(west).toBeLessThan(-74.0082);
    expect(east).toBeGreaterThan(-74.0082);
    expect(south).toBeLessThan(40.712);
    expect(north).toBeGreaterThan(40.712);
  });
});

describe("network map bounds", () => {
  it("initial bounds match generated route envelope", () => {
    expect(NETWORK_MAP_INITIAL_BOUNDS).toEqual([
      [NETWORK_MAP_ROUTE_BOUNDS.latMin, NETWORK_MAP_ROUTE_BOUNDS.lonMin],
      [NETWORK_MAP_ROUTE_BOUNDS.latMax, NETWORK_MAP_ROUTE_BOUNDS.lonMax],
    ]);
  });

  it("max bounds match generated pan envelope", () => {
    expect(NETWORK_MAP_MAX_BOUNDS).toEqual([
      [NETWORK_MAP_PAN_BOUNDS.latMin, NETWORK_MAP_PAN_BOUNDS.lonMin],
      [NETWORK_MAP_PAN_BOUNDS.latMax, NETWORK_MAP_PAN_BOUNDS.lonMax],
    ]);
  });

  it("exports MapLibre lon/lat max bounds", () => {
    const [[west, south], [east, north]] = networkMapMaxBoundsLngLat();
    expect(west).toBeLessThan(east);
    expect(south).toBeLessThan(north);
    expect(west).toBeLessThan(-74);
    expect(east).toBeGreaterThan(-74);
    expect(east).toBeLessThan(-73.84);
  });
});

describe("panBoundsAroundView", () => {
  const usual: [[number, number], [number, number]] = [[-74.4, 40.4], [-73.8, 40.9]];

  it("keeps the usual limits when the view is well inside them", () => {
    expect(panBoundsAroundView(usual, [[-74.2, 40.6], [-74.1, 40.7]])).toEqual(usual);
  });

  it("widens only the sides the view crosses", () => {
    const [[west, south], [east, north]] = panBoundsAroundView(usual, [[-74.2, 40.2], [-74, 40.6]]);
    expect([west, east, north]).toEqual([-74.4, -73.8, 40.9]);
    expect(south).toBeCloseTo(40);
  });
});
