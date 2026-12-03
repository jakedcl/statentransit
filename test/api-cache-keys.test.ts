import { describe, expect, it } from "vitest";
import {
  agencyRoutesCacheKey,
  stopMonitoringCacheKey,
  vehicleMonitoringCacheKey,
} from "../src/mta/api-cache-keys";

describe("API cache keys", () => {
  it("stop monitoring ignores unknown query params", () => {
    const a = stopMonitoringCacheKey("200535", true);
    const b = stopMonitoringCacheKey("200535", true);
    expect(a).toBe(b);
    expect(a).toContain("200535");
    expect(stopMonitoringCacheKey("200535", false)).not.toBe(a);
  });

  it("vehicle monitoring keys by line ref only", () => {
    expect(vehicleMonitoringCacheKey("SIM3C")).toContain("SIM3C");
  });

  it("agency routes normalize search query", () => {
    expect(agencyRoutesCacheKey("MTA NYCT", "  SIM3 ")).toBe(
      agencyRoutesCacheKey("MTA NYCT", "sim3"),
    );
  });
});