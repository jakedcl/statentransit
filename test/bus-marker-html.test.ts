import { describe, expect, it } from "vitest";
import { buildNetworkBusMarkerHtml } from "../client/lib/bus-marker-html";

describe("buildNetworkBusMarkerHtml", () => {
  it("renders circular marker with suffix-only label and bearing tick", () => {
    const html = buildNetworkBusMarkerHtml({
      routeShort: "SIM35",
      color: "#2850AD",
      bearing: 90,
    });
    expect(html).toContain("bus-marker-disc");
    expect(html).not.toContain("bus-marker-prefix");
    expect(html).not.toContain(">SIM<");
    expect(html).toContain(">35<");
    expect(html).toMatch(/>\s*35\s*</);
    expect(html).toContain("rotate(90deg)");
    expect(html).toContain("bus-marker-bearing");
    expect(html).toContain("bus-marker-arrow");
  });

  it("draws no arrow without a bearing", () => {
    const html = buildNetworkBusMarkerHtml({
      routeShort: "SIM1",
      color: "#B42318",
      bearing: null,
    });
    expect(html).not.toContain("bus-marker-bearing");
    expect(html).not.toContain("<svg");
  });

  it("marks selected buses", () => {
    const html = buildNetworkBusMarkerHtml({
      routeShort: "SIM3C",
      color: "#00A160",
      bearing: null,
      selected: true,
    });
    expect(html).toContain("bus-marker--selected");
    expect(html).toContain(">3C<");
    expect(html).not.toContain(">SIM<");
  });
});
