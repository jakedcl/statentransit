import { describe, expect, it } from "vitest";
import { networkMapData, networkMapRouteList } from "../src/gtfs/network-map-data";

describe("gtfs-network-map.json", () => {
  it("includes every SIM route from Staten Island GTFS", () => {
    const routes = networkMapRouteList(networkMapData);
    expect(networkMapData.routeCount).toBe(routes.length);
    expect(routes.length).toBeGreaterThanOrEqual(25);
    for (const short of routes) {
      expect(short.startsWith("SIM")).toBe(true);
    }
  });

  it("stays under 2 MiB raw JSON (densified GTFS shapes)", () => {
    const bytes = new TextEncoder().encode(JSON.stringify(networkMapData)).length;
    expect(bytes).toBeLessThan(2 * 1024 * 1024);
  });
});