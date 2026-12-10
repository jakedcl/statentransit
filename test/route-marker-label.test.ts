import { describe, expect, it } from "vitest";
import {
  routeMarkerLabel,
  routeMarkerLabelParts,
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

describe("routeMarkerLabelParts", () => {
  it("splits trailing C and X for express markers", () => {
    expect(routeMarkerLabelParts("33C")).toEqual({ body: "33", suffix: "C" });
    expect(routeMarkerLabelParts("3C")).toEqual({ body: "3", suffix: "C" });
    expect(routeMarkerLabelParts("4X")).toEqual({ body: "4", suffix: "X" });
    expect(routeMarkerLabelParts("22")).toEqual({ body: "22", suffix: null });
  });
});

describe("routeMarkerLabelSizeClass", () => {
  it("uses single, double, and suffix body tiers from bus-marker config", () => {
    expect(routeMarkerLabelSizeClass("8")).toBe("");
    expect(routeMarkerLabelSizeClass("3C")).toBe("");
    expect(routeMarkerLabelSizeClass("22")).toBe("bus-marker-code--double");
    expect(routeMarkerLabelSizeClass("33C")).toBe("bus-marker-code--double");
    expect(routeMarkerLabelSizeClass("33CC")).toBe("bus-marker-code--mini");
  });
});