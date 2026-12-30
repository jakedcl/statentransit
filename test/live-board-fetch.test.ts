import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchLiveBoard,
  normalizeStopIdsForMonitoring,
} from "../client/lib/api";
import { STOP_MONITORING_BATCH_SIZE } from "../config/arrivals";

describe("normalizeStopIdsForMonitoring", () => {
  it("dedupes and drops invalid ids", () => {
    expect(normalizeStopIdsForMonitoring(["200535", " x", "200535", "SIM1"])).toEqual([
      "200535",
    ]);
    expect(normalizeStopIdsForMonitoring(["MTA_200535", "MTA NYCT_203614"])).toEqual([
      "200535",
      "203614",
    ]);
  });
});

const SI_VICTORY_IDS = [
  "200537",
  "200535",
  "200534",
  "203615",
  "203613",
  "203612",
  "203614",
  "203616",
  "203164",
  "204088",
  "203611",
  "203617",
  "201730",
];

describe("fetchLiveBoard batching", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("chunks Staten Island Victory Blvd nearby (13 stops, travelDirection all)", async () => {
    const liveBoardUrls: string[] = [];
    const monitoringUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/live/board")) {
          liveBoardUrls.push(url);
          const batch =
            new URL(url, "https://simbus.test").searchParams.get("ids")?.split(",") ?? [];
          return new Response(
            JSON.stringify({
              asOf: "2026-01-01T00:00:00.000Z",
              vehicles: [],
              vehiclesFetchedAt: "2026-01-01T00:00:00.000Z",
              feedStatus: "ok",
              monitoring: Object.fromEntries(
                batch.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
              ),
              activeRoutes: ["SIM34"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/stops/monitoring")) {
          monitoringUrls.push(url);
          const batch =
            new URL(url, "https://simbus.test").searchParams.get("ids")?.split(",") ?? [];
          return new Response(
            JSON.stringify(
              Object.fromEntries(
                batch.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
              ),
            ),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        throw new Error(url);
      }),
    );
    const payload = await fetchLiveBoard(SI_VICTORY_IDS, "all", { includeActiveRoutes: true });
    expect(liveBoardUrls).toHaveLength(1);
    expect(monitoringUrls).toHaveLength(1);
    expect(Object.keys(payload.monitoring)).toHaveLength(13);
  });

  it("chunks at 12: primary live board then batched monitoring", async () => {
    const ids = Array.from({ length: 15 }, (_, i) => String(200_000 + i));
    const liveBoardUrls: string[] = [];
    const monitoringUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/live/board")) {
          liveBoardUrls.push(url);
          const params = new URL(url, "https://simbus.test").searchParams;
          const batch = params.get("ids")?.split(",") ?? [];
          return new Response(
            JSON.stringify({
              asOf: "2026-01-01T00:00:00.000Z",
              vehicles: [{ id: "v1" }],
              vehiclesFetchedAt: "2026-01-01T00:00:00.000Z",
              feedStatus: "ok",
              monitoring: Object.fromEntries(
                batch.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
              ),
              activeRoutes: ["SIM1"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/stops/monitoring")) {
          monitoringUrls.push(url);
          const params = new URL(url, "https://simbus.test").searchParams;
          const batch = params.get("ids")?.split(",") ?? [];
          return new Response(
            JSON.stringify(
              Object.fromEntries(
                batch.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
              ),
            ),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    const payload = await fetchLiveBoard(ids, "to_staten_island", {
      includeActiveRoutes: true,
    });

    expect(liveBoardUrls).toHaveLength(1);
    expect(
      new URL(liveBoardUrls[0]!, "https://simbus.test").searchParams.get("ids")?.split(","),
    ).toHaveLength(STOP_MONITORING_BATCH_SIZE);
    expect(monitoringUrls).toHaveLength(1);
    expect(
      new URL(monitoringUrls[0]!, "https://simbus.test").searchParams.get("ids")?.split(","),
    ).toHaveLength(3);
    expect(Object.keys(payload.monitoring)).toHaveLength(15);
    expect(payload.activeRoutes).toEqual(["SIM1"]);
  });

  it("keeps arrivals when an extra monitoring batch fails", async () => {
    const ids = Array.from({ length: STOP_MONITORING_BATCH_SIZE + 2 }, (_, i) =>
      String(300_000 + i),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/live/board")) {
          const batch =
            new URL(url, "https://simbus.test").searchParams.get("ids")?.split(",") ?? [];
          return new Response(
            JSON.stringify({
              asOf: "2026-01-01T00:00:00.000Z",
              vehicles: [],
              vehiclesFetchedAt: "2026-01-01T00:00:00.000Z",
              feedStatus: "ok",
              monitoring: Object.fromEntries(
                batch.map((id) => [id, { stopCode: id, arrivals: [], alerts: [] }]),
              ),
              activeRoutes: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/stops/monitoring")) {
          return new Response("bad", { status: 500 });
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    const payload = await fetchLiveBoard(ids, "all");
    expect(Object.keys(payload.monitoring)).toHaveLength(ids.length);
    expect(
      Object.values(payload.monitoring).filter((row) => row != null),
    ).toHaveLength(STOP_MONITORING_BATCH_SIZE);
    expect(payload.monitoring["300000"]).not.toBeNull();
    expect(payload.monitoring[String(300_000 + STOP_MONITORING_BATCH_SIZE)]).toBeNull();
  });
});