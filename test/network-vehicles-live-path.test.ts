import { afterEach, describe, expect, it, vi } from "vitest";
import { buildNetworkVehiclesResponse } from "../src/mta/network-vehicles";

const empty = { Siri: { ServiceDelivery: { VehicleMonitoringDelivery: [{ VehicleActivity: [] }] } } };

describe("live network vehicle loading", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses a single agency-wide operator feed (no per-line fan-out)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(empty)));
    vi.stubGlobal("fetch", fetchMock);
    const body = await (await buildNetworkVehiclesResponse(
      { MTA_BUSTIME_API_KEY: "test-key" },
      15,
    )).json() as { fetchMode: string; upstreamCalls: number };
    const urls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(body.fetchMode).toBe("operator");
    expect(urls.some((u) => u.includes("OperatorRef"))).toBe(true);
    expect(urls.some((u) => u.includes("LineRef="))).toBe(false);
    expect(body.upstreamCalls).toBeGreaterThanOrEqual(1);
    expect(body.upstreamCalls).toBeLessThanOrEqual(2);
  });
});