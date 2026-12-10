import { describe, expect, it } from "vitest";
import {
  NETWORK_MAP_INITIAL_BOUNDS,
  NETWORK_MAP_LINE_BOUNDS,
  NETWORK_MAP_MAX_BOUNDS,
} from "../config/network-map.ts";
import {
  addPaddingMargin,
  paddingFromObstacles,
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

describe("network map bounds", () => {
  it("initial bounds cover the full SIM line extent", () => {
    const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
    expect(latMin).toBeLessThan(NETWORK_MAP_LINE_BOUNDS.latMin);
    expect(latMax).toBeGreaterThan(NETWORK_MAP_LINE_BOUNDS.latMax);
    expect(lonMin).toBeLessThan(NETWORK_MAP_LINE_BOUNDS.lonMin);
    expect(lonMax).toBeGreaterThan(NETWORK_MAP_LINE_BOUNDS.lonMax);
  });

  it("max bounds extend beyond initial for pan room", () => {
    const [[iLatMin, iLonMin], [iLatMax, iLonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
    const [[mLatMin, mLonMin], [mLatMax, mLonMax]] = NETWORK_MAP_MAX_BOUNDS;
    expect(mLatMin).toBeLessThan(iLatMin);
    expect(mLonMin).toBeLessThan(iLonMin);
    expect(mLatMax).toBeGreaterThan(iLatMax);
    expect(mLonMax).toBeGreaterThan(iLonMax);
  });

  it("exports MapLibre lon/lat max bounds", () => {
    const [[west, south], [east, north]] = networkMapMaxBoundsLngLat();
    expect(west).toBeLessThan(east);
    expect(south).toBeLessThan(north);
    expect(west).toBeLessThan(-74);
    expect(east).toBeGreaterThan(-74);
  });
});