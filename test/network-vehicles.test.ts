import { describe, expect, it, vi } from "vitest";
import { networkMapData, networkMapRouteList } from "../src/gtfs/network-map-data";
import { NETWORK_VEHICLE_MAX_BACKFILL_LINES } from "../config/network-map";
import {
  batchedLinesForNetworkMap,
  buildNetworkVehiclesResponse,
} from "../src/mta/network-vehicles";
import { loadFixture } from "../src/mta/load-fixture";
import { parseVehicleMonitoringResponse } from "../src/mta/parse-siri";
import {
  compactVehiclesWithDebug,
  toCompactVehicle,
} from "../src/mta/compact-vehicles";
import * as mtaClient from "../src/mta/client";
import { fixtureFileName } from "../src/mta/fixtures";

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
    expect(["operator", "operator-then-batched"]).toContain(body.fetchMode);
    expect(body.feedStatus).toBe("ok");
    expect(body.upstreamCalls).toBeGreaterThanOrEqual(1);
  });

  it("falls back to batched lines when operator feed is empty", async () => {
    const spy = vi.spyOn(mtaClient, "fetchMtaJson").mockImplementation(
      async (_env, _url, fixtureKey) => {
        const fetchedAt = new Date().toISOString();
        if (fixtureKey.includes("operator=MTA")) {
          return {
            data: await loadFixture("vehicle-monitoring-operator-empty"),
            source: "fixture" as const,
            fetchedAt,
          };
        }
        const name = fixtureFileName(fixtureKey);
        if (!name) {
          return {
            data: await loadFixture("vehicle-monitoring-SIM3C"),
            source: "fixture" as const,
            fetchedAt,
          };
        }
        return {
          data: await loadFixture(name),
          source: "fixture" as const,
          fetchedAt,
        };
      },
    );

    const res = await buildNetworkVehiclesResponse({}, 15, { debug: true });
    const body = (await res.json()) as {
      vehicles: unknown[];
      fetchMode: string;
      upstreamCalls: number;
      debug?: { usedBatchedFallback: boolean };
    };
    expect(body.fetchMode).toBe("operator-then-batched");
    expect(body.debug?.usedBatchedFallback).toBe(true);
    expect(body.vehicles.length).toBeGreaterThan(0);
    expect(body.upstreamCalls).toBeGreaterThan(1);
    const mapCount = networkMapRouteList(networkMapData).length;
    // Operator calls plus the capped per-line backfill, never all lines (Workers subrequest limit).
    expect(body.upstreamCalls).toBeGreaterThanOrEqual(
      Math.min(mapCount, NETWORK_VEHICLE_MAX_BACKFILL_LINES),
    );
    expect(body.upstreamCalls).toBeLessThanOrEqual(
      NETWORK_VEHICLE_MAX_BACKFILL_LINES + 2,
    );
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

  it("uses batched lines when operator fetch throws", async () => {
    vi.spyOn(mtaClient, "fetchMtaJson").mockImplementation(async () => {
      throw new Error("upstream down");
    });

    const res = await buildNetworkVehiclesResponse({}, 15);
    const body = (await res.json()) as {
      fetchMode: string;
      feedStatus: string;
    };
    expect(body.fetchMode).toBe("batched-lines");
    expect(["partial", "operator_failed"]).toContain(body.feedStatus);
    vi.restoreAllMocks();
  });
});