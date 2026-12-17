import { describe, expect, it } from "vitest";
import {
  SIM_SERVICE_BOUNDS,
  isInSimServiceArea,
} from "../config/sim-service-area";

describe("SIM service area", () => {
  it("covers the SIM Manhattan / Staten Island corridor", () => {
    expect(SIM_SERVICE_BOUNDS.latMin).toBe(40.48);
    expect(SIM_SERVICE_BOUNDS.lonMax).toBeGreaterThan(-74);
  });

  it("includes Manhattan SIM pickups and Staten Island", () => {
    expect(isInSimServiceArea(40.7132, -74.0089)).toBe(true);
    expect(isInSimServiceArea(40.6149, -74.1345)).toBe(true);
  });

  it("excludes far-away and nearby-outside points", () => {
    expect(isInSimServiceArea(41.8781, -87.6298)).toBe(false);
    expect(isInSimServiceArea(40.52, -74.35)).toBe(false);
  });
});