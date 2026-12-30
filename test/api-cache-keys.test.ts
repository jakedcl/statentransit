import { describe, expect, it } from "vitest";
import { DEFAULT_AGENCY_ID } from "../config/agencies";
import {
  agencyCachePrefix,
  agencyRoutesCacheKey,
  busAlertsCacheKey,
  networkVehiclesCacheKey,
  scheduleDeparturesCacheKey,
  stopInfoCacheKey,
  stopMonitoringCacheKey,
  tripPlanMonitoringCacheKey,
  vehicleMonitoringCacheKey,
} from "../src/upstream/cache-keys";
import {
  nycferryDeparturesCacheKey,
  nycferryRtCacheKey,
  pathDeparturesCacheKey,
  siferryDeparturesCacheKey,
} from "../src/ferry/cache-keys";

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

  it("namespaces every live key by registry agency id", () => {
    const mta = agencyCachePrefix(DEFAULT_AGENCY_ID);
    expect(stopMonitoringCacheKey("200535", true).startsWith(mta)).toBe(true);
    expect(stopInfoCacheKey("200535").startsWith(mta)).toBe(true);
    expect(vehicleMonitoringCacheKey("SIM3C").startsWith(mta)).toBe(true);
    expect(agencyRoutesCacheKey("MTA NYCT", undefined).startsWith(mta)).toBe(true);
    expect(networkVehiclesCacheKey().startsWith(mta)).toBe(true);
    expect(busAlertsCacheKey().startsWith(mta)).toBe(true);
    expect(tripPlanMonitoringCacheKey("200535").startsWith(mta)).toBe(true);
  });

  it("does not collide the same resource path across agencies", () => {
    const mtaStop = stopMonitoringCacheKey("200535", true, false, DEFAULT_AGENCY_ID);
    const ferryStop = stopMonitoringCacheKey("200535", true, false, "nyc-ferry");
    expect(mtaStop).not.toBe(ferryStop);
    expect(networkVehiclesCacheKey(DEFAULT_AGENCY_ID)).not.toBe(
      networkVehiclesCacheKey("nyc-ferry"),
    );
    expect(busAlertsCacheKey(DEFAULT_AGENCY_ID)).not.toBe(busAlertsCacheKey("nyc-ferry"));
  });

  it("puts SI Ferry schedule keys under the ferry agency id", () => {
    const input = {
      stopId: "sif:stgeorge",
      limit: 6,
      destinationStopId: "sif:whitehall",
      atBucket: "2026-12-30T12:10:00.000Z",
    };
    const key = siferryDeparturesCacheKey(input);
    expect(key.startsWith(agencyCachePrefix("nyc-dot-siferry"))).toBe(true);
    expect(key).toBe(scheduleDeparturesCacheKey("nyc-dot-siferry", input));
    expect(key).not.toContain("/agency/mta-nyct-sim/");
  });

  it("puts NYC Ferry schedule and RT keys under the nyc-ferry agency id", () => {
    const input = {
      stopId: "nycf:137",
      limit: 6,
      destinationStopId: "",
      atBucket: "2026-12-30T12:10:00.000Z",
      live: true,
    };
    const departures = nycferryDeparturesCacheKey(input);
    expect(departures.startsWith(agencyCachePrefix("nyc-ferry"))).toBe(true);
    expect(departures).toContain("live=1");
    expect(departures).not.toContain("/agency/mta-nyct-sim/");
    expect(nycferryRtCacheKey("tripupdate")).toBe(
      `${agencyCachePrefix("nyc-ferry")}/rt/tripupdate`,
    );
    expect(nycferryRtCacheKey("alert")).not.toBe(busAlertsCacheKey());
  });

  it("puts PATH schedule keys under the path agency id", () => {
    const input = {
      stopId: "path:place_WTC",
      limit: 6,
      destinationStopId: "path:place_NWK",
      headsign: "Newark",
      atBucket: "2027-01-05T12:50:00.000Z",
    };
    const key = pathDeparturesCacheKey(input);
    expect(key.startsWith(agencyCachePrefix("path"))).toBe(true);
    expect(key).toContain("headsign=Newark");
    expect(key).not.toContain("/agency/mta-nyct-sim/");
    expect(key).not.toContain("/agency/nyc-ferry/");
  });
});
