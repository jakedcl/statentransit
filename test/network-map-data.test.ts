import { describe, expect, it } from "vitest";
import {
  networkMapData,
  networkMapPublicData,
  networkMapRouteList,
} from "../src/gtfs/network-map-data";

describe("gtfs-network-map.json", () => {
  it("includes every SIM route from Staten Island GTFS", () => {
    const routes = networkMapRouteList(networkMapData);
    expect(networkMapData.routeCount).toBe(routes.length);
    expect(routes.length).toBeGreaterThanOrEqual(25);
    for (const short of routes) {
      expect(short.startsWith("SIM")).toBe(true);
    }
  });

  it("keeps the public map shell under 2 MiB (lines ship separately)", () => {
    const bytes = new TextEncoder().encode(
      JSON.stringify(networkMapPublicData),
    ).length;
    expect(bytes).toBeLessThan(2 * 1024 * 1024);
  });
});