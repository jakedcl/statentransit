import { describe, expect, it } from "vitest";
import { buildNetworkBusMarkerHtml } from "../client/lib/bus-marker-html";

describe("buildNetworkBusMarkerHtml", () => {
  it("renders circular marker with short label and bearing tick", () => {
    const html = buildNetworkBusMarkerHtml({
      routeShort: "SIM35",
      color: "#2850AD",
      bearing: 90,
    });
    expect(html).toContain("network-bus-marker-disc");
    expect(html).toContain(">35<");
    expect(html).toMatch(/>\s*35\s*</);
    expect(html).toContain("rotate(90deg)");
    expect(html).toContain("network-bus-marker-bearing");
  });
});