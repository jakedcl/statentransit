import { describe, expect, it } from "vitest";
import { DEFAULT_ROUTE_SHORTCUTS } from "../config/favorites";
import { buildNetworkVehiclesResponse } from "../src/mta/network-vehicles";
import { loadFixture } from "../src/mta/load-fixture";
import { parseVehicleMonitoringResponse } from "../src/mta/parse-siri";
import { toCompactVehicle } from "../src/mta/compact-vehicles";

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
});

describe("buildNetworkVehiclesResponse", () => {
  it("returns JSON 200 in fixture mode without 27-route fanout", async () => {
    const res = await buildNetworkVehiclesResponse({}, 12);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      vehicles: unknown[];
      upstreamCalls: number;
      fetchMode: string;
    };
    expect(body.upstreamCalls).toBeLessThanOrEqual(
      DEFAULT_ROUTE_SHORTCUTS.length + 1,
    );
    expect(["operator", "batched-lines"]).toContain(body.fetchMode);
  });
});