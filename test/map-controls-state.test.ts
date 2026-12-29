import { describe, expect, it } from "vitest";
import {
  layersOnMapColumn,
  mapNeedsCompassControl,
} from "../client/lib/map-controls-state";

describe("mapNeedsCompassControl", () => {
  it("hides at north and zero pitch", () => {
    expect(mapNeedsCompassControl(0, 0)).toBe(false);
    expect(mapNeedsCompassControl(0.2, 0.2)).toBe(false);
  });

  it("shows when bearing or pitch exceeds epsilon", () => {
    expect(mapNeedsCompassControl(12, 0)).toBe(true);
    expect(mapNeedsCompassControl(-3, 0)).toBe(true);
    expect(mapNeedsCompassControl(0, 8)).toBe(true);
  });
});

describe("layersOnMapColumn", () => {
  it("keeps layers on the map column for planner half sheet on mobile", () => {
    expect(layersOnMapColumn("/plan", false, "half")).toBe(true);
  });

  it("moves layers off the map column for planner full sheet on mobile", () => {
    expect(layersOnMapColumn("/plan", false, "full")).toBe(false);
  });

  it("does not float layers over a route page at full", () => {
    expect(layersOnMapColumn("/route/SIM1C", false, "full")).toBe(false);
    expect(layersOnMapColumn("/route/SIM1C", false, "half")).toBe(true);
  });

  it("keeps home layers in sheet chrome on mobile", () => {
    expect(layersOnMapColumn("/", false, "full")).toBe(false);
  });

  it("always uses the map column on desktop", () => {
    expect(layersOnMapColumn("/", true, "full")).toBe(true);
    expect(layersOnMapColumn("/plan", true, "full")).toBe(true);
  });
});