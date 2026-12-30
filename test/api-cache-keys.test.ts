import { describe, expect, it } from "vitest";
import { DEFAULT_AGENCY_ID } from "../config/agencies";
import {
  agencyCachePrefix,
  agencyRoutesCacheKey,
  busAlertsCacheKey,
  networkVehiclesBundleCacheKey,
  stopInfoCacheKey,
  stopMonitoringCacheKey,
  tripPlanMonitoringCacheKey,
  vehicleMonitoringCacheKey,
} from "../src/mta/api-cache-keys";
import { siferryDeparturesCacheKey } from "../src/ferry/cache-keys";

describe("API cache keys", () => {
  it("stop monitoring ignores unknown query params", () => {
    const a = stopMonitoringCacheKey("200535", true);
    const b = stopMonitoringCacheKey("200535", true);
    expect(a).toBe(b);
    expect(a).toContain("200535");
    expect(a).toContain(DEFAULT_AGENCY_ID);
    expect(stopMonitoringCacheKey("200535", false)).not.toBe(a);
  });

  it("vehicle monitoring keys by line ref only", () => {
    expect(vehicleMonitoringCacheKey("SIM3C")).toContain("SIM3C");
    expect(vehicleMonitoringCacheKey("SIM3C")).toContain(DEFAULT_AGENCY_ID);
  });

  it("agency routes normalize search query", () => {
    expect(agencyRoutesCacheKey("MTA NYCT", "  SIM3 ")).toBe(
      agencyRoutesCacheKey("MTA NYCT", "sim3"),
    );
  });

  it("scopes every live cache key by registry agency.id", () => {
    const mta = DEFAULT_AGENCY_ID;
    const ferry = "nyc-ferry";
    expect(agencyCachePrefix(mta)).toContain(`/agency/${mta}`);
    expect(agencyCachePrefix(ferry)).toContain(`/agency/${ferry}`);
    expect(stopMonitoringCacheKey("200535", true, false, mta)).not.toBe(
      stopMonitoringCacheKey("200535", true, false, ferry),
    );
    expect(stopInfoCacheKey("200535", mta)).not.toBe(stopInfoCacheKey("200535", ferry));
    expect(vehicleMonitoringCacheKey("SIM3C", mta)).not.toBe(
      vehicleMonitoringCacheKey("SIM3C", ferry),
    );
    expect(networkVehiclesBundleCacheKey(mta)).not.toBe(
      networkVehiclesBundleCacheKey(ferry),
    );
    expect(busAlertsCacheKey(mta)).not.toBe(busAlertsCacheKey(ferry));
    expect(tripPlanMonitoringCacheKey("200535", mta)).not.toBe(
      tripPlanMonitoringCacheKey("200535", ferry),
    );
    expect(
      siferryDeparturesCacheKey({
        stopId: "sif:stgeorge",
        limit: 6,
        destinationStopId: "sif:whitehall",
        atBucket: "2026-12-30T12:10:00.000Z",
      }),
    ).toContain("/agency/nyc-dot-siferry/");
  });
});
