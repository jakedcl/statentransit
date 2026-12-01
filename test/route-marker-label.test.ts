import { describe, expect, it } from "vitest";
import {
  routeMarkerLabel,
  routeMarkerLabelSizeClass,
} from "../config/route-marker-label";

describe("routeMarkerLabel", () => {
  it("strips configured route prefix from GTFS short names", () => {
    expect(routeMarkerLabel("SIM35")).toBe("35");
    expect(routeMarkerLabel("SIM3C")).toBe("3C");
    expect(routeMarkerLabel("SIM33C")).toBe("33C");
    expect(routeMarkerLabel("SIM31")).toBe("31");
  });

  it("strips agency from SIRI LineRef", () => {
    expect(routeMarkerLabel("MTA NYCT_SIM34")).toBe("34");
    expect(routeMarkerLabel("MTA_NYCT_SIM3C")).toBe("3C");
  });
});

describe("routeMarkerLabelSizeClass", () => {
  it("tightens font class for 3+ character labels", () => {
    expect(routeMarkerLabelSizeClass("33C")).toBe(
      "network-bus-marker-label--tight",
    );
    expect(routeMarkerLabelSizeClass("3C")).toBe("");
  });
});