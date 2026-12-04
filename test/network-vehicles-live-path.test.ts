import { afterEach, describe, expect, it, vi } from "vitest";
import { buildNetworkVehiclesResponse, batchedLinesForNetworkMap } from "../src/mta/network-vehicles";

const env = { MTA_BUSTIME_API_KEY: "test-key", MTA_VEHICLE_FETCH_MODE: "lines" } as Parameters<typeof buildNetworkVehiclesResponse>[0];
const empty = { Siri: { ServiceDelivery: { VehicleMonitoringDelivery: [{ VehicleActivity: [] }] } } };

describe("live network vehicle loading", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the agency-wide feed first by default", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(empty)));
    vi.stubGlobal("fetch", fetchMock);
    await buildNetworkVehiclesResponse({ MTA_BUSTIME_API_KEY: "test-key" }, 15);
    expect(String(fetchMock.mock.calls[0][0])).toContain("OperatorRef");
  });

  it("fetches each line and skips the slow agency-wide feed when lines succeed", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(empty)));
    vi.stubGlobal("fetch", fetchMock);
    const body = await (await buildNetworkVehiclesResponse(env, 15)).json() as { fetchMode: string };
    const urls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(body.fetchMode).toBe("batched-lines");
    expect(urls).toHaveLength(batchedLinesForNetworkMap(env).length);
    expect(urls.some((u) => u.includes("OperatorRef"))).toBe(false);
  });

  it("falls back to the agency-wide feed only when every line request fails", async () => {
    const fetchMock = vi.fn(async (u: string | URL | Request) =>
      String(u).includes("OperatorRef")
        ? new Response(JSON.stringify(empty))
        : new Response("nope", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    await buildNetworkVehiclesResponse(env, 15);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("OperatorRef"))).toBe(true);
  });
});
