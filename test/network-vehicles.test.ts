import { describe, expect, it, vi } from "vitest";
import { networkMapData, networkMapRouteList } from "../src/gtfs/network-map-data";
import {
  batchedLinesForNetworkMap,
  chooseBackfillLines,
  buildNetworkVehiclesResponse,
} from "../src/mta/network-vehicles";
import { loadFixture } from "../src/mta/load-fixture";
import { parseVehicleMonitoringResponse } from "../src/mta/parse-siri";
import {
  compactVehiclesWithDebug,
  toCompactVehicle,
} from "../src/mta/compact-vehicles";
import * as mtaClient from "../src/mta/client";
describe("network vehicle bundle parsing", () => {
  it("produces compact coords from SIM3C fixture", async () => {
    const body = await loadFixture("vehicle-monitoring-SIM3C");
    expect(body).toBeTruthy();
    const parsed = parseVehicleMonitoringResponse(body);
    const compact = parsed.vehicles
      .map((v) => toCompactVehicle(v))
      .filter((v) => v !== null);
    expect(compact.length).toBeGreaterThan(0);
    expect(compact[0]?.lat).toBeTypeOf("number");
    expect(compact[0]?.lon).toBeTypeOf("number");
  });

  it("merges vehicles from every VehicleMonitoringDelivery block", async () => {
    const body = await loadFixture("vehicle-monitoring-operator-MTA");
    const parsed = parseVehicleMonitoringResponse(body);
    const routes = new Set(
      parsed.vehicles.map(
        (v) => v.routeShortName ?? v.lineRef?.split("_").pop(),
      ),
    );
    expect(parsed.vehicles.length).toBeGreaterThan(1);
    expect(routes.has("SIM3C")).toBe(true);
    expect(routes.has("SIM31")).toBe(true);
  });

  it("reports filter stats for operator-shaped feed", async () => {
    const body = await loadFixture("vehicle-monitoring-operator-MTA");
    const parsed = parseVehicleMonitoringResponse(body);
    const { vehicles, debug } = compactVehiclesWithDebug(parsed.vehicles);
    expect(debug.rawCount).toBe(parsed.vehicles.length);
    expect(debug.acceptedCount).toBe(vehicles.length);
    expect(vehicles.length).toBeGreaterThan(0);
  });
});

describe("batchedLinesForNetworkMap", () => {
  it("includes every SIM route on the map, not commute shortcuts only", () => {
    const lines = batchedLinesForNetworkMap({});
    const mapRoutes = networkMapRouteList(networkMapData);
    expect(lines.length).toBe(mapRoutes.length);
    expect(lines.length).toBeGreaterThan(7);
  });
});

describe("buildNetworkVehiclesResponse", () => {
  it("returns JSON 200 in fixture mode with operator feed", async () => {
    const res = await buildNetworkVehiclesResponse({}, 15);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      vehicles: unknown[];
      upstreamCalls: number;
      fetchMode: string;
      feedStatus: string;
    };
    expect(body.vehicles.length).toBeGreaterThan(0);
    expect(body.fetchMode).toBe("operator");
    // Off-peak operator feed can still merge batched lines with partialErrors → "partial".
    expect(["ok", "partial"]).toContain(body.feedStatus);
    expect(body.upstreamCalls).toBeGreaterThanOrEqual(1);
  });

  it("returns an empty operator bundle when the agency-wide feed is empty", async () => {
    const spy = vi.spyOn(mtaClient, "fetchMtaJson").mockImplementation(async () => ({
      data: await loadFixture("vehicle-monitoring-operator-empty"),
      source: "fixture" as const,
      fetchedAt: new Date().toISOString(),
    }));

    const res = await buildNetworkVehiclesResponse({}, 15, { debug: true });
    const body = (await res.json()) as {
      vehicles: unknown[];
      fetchMode: string;
      upstreamCalls: number;
      debug?: { usedBatchedFallback: boolean; estimatedSubrequests: number };
    };
    expect(body.fetchMode).toBe("operator");
    expect(body.debug?.usedBatchedFallback).toBe(false);
    expect(body.vehicles.length).toBe(0);
    expect(body.upstreamCalls).toBeLessThanOrEqual(2);
    expect(body.debug?.estimatedSubrequests).toBeLessThanOrEqual(2);
    spy.mockRestore();
  });

  it("uses short cache max-age when no vehicles", async () => {
    vi.spyOn(mtaClient, "fetchMtaJson").mockImplementation(async () => ({
      data: await loadFixture("vehicle-monitoring-operator-empty"),
      source: "fixture" as const,
      fetchedAt: new Date().toISOString(),
    }));

    const res = await buildNetworkVehiclesResponse({}, 15);
    expect(res.headers.get("Cache-Control")).toMatch(/max-age=5\b/);
    vi.restoreAllMocks();
  });

  it("returns debug payload when requested", async () => {
    const res = await buildNetworkVehiclesResponse({}, 15, { debug: true });
    const body = (await res.json()) as {
      debug?: { rawCount: number; vehiclesByRoute: Record<string, number> };
    };
    expect(body.debug?.rawCount).toBeGreaterThan(0);
    expect(Object.keys(body.debug?.vehiclesByRoute ?? {}).length).toBeGreaterThan(
      0,
    );
  });

  it("marks operator_failed when agency-wide fetch throws", async () => {
    vi.spyOn(mtaClient, "fetchMtaJson").mockImplementation(async () => {
      throw new Error("upstream down");
    });

    const res = await buildNetworkVehiclesResponse({}, 15);
    const body = (await res.json()) as {
      fetchMode: string;
      feedStatus: string;
      vehicles: unknown[];
    };
    expect(body.fetchMode).toBe("operator");
    expect(body.feedStatus).toBe("operator_failed");
    expect(body.vehicles.length).toBe(0);
    vi.restoreAllMocks();
  });
});
describe("chooseBackfillLines", () => {
  const lines = Array.from({ length: 20 }, (_, i) => `SIM${i + 1}`);
  const none = new Set<string>();

  it("takes everything when under the cap", () => {
    const r = chooseBackfillLines(lines.slice(0, 5), none, 12, 3);
    expect(r.selected).toEqual(lines.slice(0, 5));
    expect(r.deferred).toEqual([]);
  });

  it("never exceeds the cap and splits candidates between selected and deferred", () => {
    const r = chooseBackfillLines(lines, none, 12, 7);
    expect(r.selected).toHaveLength(12);
    expect(new Set([...r.selected, ...r.deferred]).size).toBe(20);
    expect(r.selected.filter((l) => r.deferred.includes(l))).toEqual([]);
  });

  it("puts lines with trips soon ahead of idle lines", () => {
    const active = new Set(["SIM18", "SIM19", "SIM20"]);
    for (let seed = 0; seed < 10; seed++) {
      const r = chooseBackfillLines(lines, active, 12, seed);
      expect(r.selected).toEqual(expect.arrayContaining([...active]));
    }
  });

  it("reaches every line over successive rotations instead of the same first lines", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 4; seed++) {
      chooseBackfillLines(lines, none, 12, seed).selected.forEach((l) => seen.add(l));
    }
    expect(seen.size).toBe(20);
  });

  it("rotates among active lines when there are more of them than the cap", () => {
    const active = new Set(lines);
    const seen = new Set<string>();
    for (let seed = 0; seed < 4; seed++) {
      const r = chooseBackfillLines(lines, active, 12, seed);
      expect(r.selected).toHaveLength(12);
      r.selected.forEach((l) => seen.add(l));
    }
    expect(seen.size).toBe(20);
  });
});

