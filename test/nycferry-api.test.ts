import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];
const rtDir = join(import.meta.dirname, "fixtures/nycferry/rt");

function pb(name: string): Buffer {
  return readFileSync(join(rtDir, name));
}

function stubCaches() {
  const stored = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: {
      match: async (request: Request) => stored.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        stored.set(request.url, response.clone());
      },
    },
  });
  return stored;
}

describe("GET /api/schedule/departures NYC Ferry", () => {
  beforeEach(() => {
    stubCaches();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns scheduled St. George departures when at= is set", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("schedule-only request must not hit NYC Ferry RT");
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=nycf:137&limit=3&at=2026-12-30T12:10:00.000Z`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      agencyId: string;
      stopId: string;
      realtime: string;
      departures: Array<{ status: string; routeId: string }>;
    };
    expect(body.agencyId).toBe("nyc-ferry");
    expect(body.stopId).toBe("nycf:137");
    expect(body.realtime).toBe("skipped");
    expect(body.departures).toHaveLength(3);
    expect(body.departures.every((d) => d.status === "scheduled")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("merges live trip updates when at is omitted", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("tripupdate")) {
        return new Response(pb("tripupdate.pb"), {
          headers: { "Content-Type": "application/x-protobuf" },
        });
      }
      if (url.includes("vehicleposition")) {
        return new Response(pb("vehicleposition.pb"), {
          headers: { "Content-Type": "application/x-protobuf" },
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=nycf:137&limit=6`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      realtime: string;
      departures: Array<{ status: string }>;
    };
    expect(body.realtime).toBe("ok");
    expect(body.departures.length).toBeGreaterThan(0);
    expect(body.departures.every((d) => d.status === "live" || d.status === "scheduled")).toBe(
      true,
    );

    const cached = await app.request(
      `${origin}/api/schedule/departures?stopId=nycf:137&limit=6`,
      undefined,
      env,
    );
    expect(cached.headers.get("X-Cache")).toBe("HIT");
  });

  it("falls back to scheduled times when NYC Ferry RT is down", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("connexionz down");
    });
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=nycf:137&limit=2`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      realtime: string;
      departures: Array<{ status: string }>;
    };
    expect(body.realtime).toBe("unavailable");
    expect(body.departures.every((d) => d.status === "scheduled")).toBe(true);
  });
});

describe("GET /api/ferry/vehicles", () => {
  beforeEach(() => {
    stubCaches();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns cached NYC Ferry boat positions from the vehicle feed", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("vehicleposition")) {
        return new Response(pb("vehicleposition.pb"), {
          headers: { "Content-Type": "application/x-protobuf" },
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const res = await app.request(
      `${origin}/api/ferry/vehicles?agency=nyc-ferry`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      agencyId: string;
      vehicles: Array<{ vehicleId: string | null; lat: number; lon: number }>;
    };
    expect(body.agencyId).toBe("nyc-ferry");
    expect(body.vehicles.length).toBeGreaterThan(5);
    expect(body.vehicles[0]?.lat).toBeGreaterThan(40);
    expect(body.vehicles.some((v) => v.vehicleId === "1")).toBe(true);
  });
});

describe("NYC Ferry failure isolation", () => {
  beforeEach(() => {
    stubCaches();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps SI Ferry and bus endpoints working when NYC Ferry is down", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("nycferry.connexionz.net") || url.includes("gtfsrealtime")) {
        throw new Error("nyc ferry down");
      }
      if (url.includes("bus-alerts") || url.includes("mtagtfsfeeds")) {
        return Response.json({ entity: [] });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const siferry = await app.request(
      `${origin}/api/schedule/departures?stopId=sif:stgeorge&limit=2&at=2026-12-30T12:10:00.000Z`,
      undefined,
      env,
    );
    expect(siferry.status).toBe(200);
    const siferryBody = (await siferry.json()) as { agencyId: string; departures: unknown[] };
    expect(siferryBody.agencyId).toBe("nyc-dot-siferry");
    expect(siferryBody.departures.length).toBe(2);

    const health = await app.request(`${origin}/api/health`, undefined, env);
    expect(health.status).toBe(200);

    const alerts = await app.request(
      `${origin}/api/alerts?routes=SIM3C`,
      undefined,
      env,
    );
    expect(alerts.status).toBe(200);
    const alertsBody = (await alerts.json()) as {
      alerts: Array<{ agencyId?: string }>;
    };
    expect(alertsBody.alerts.every((a) => a.agencyId !== "nyc-ferry")).toBe(true);

    const nearby = await app.request(
      `${origin}/api/stops/nearby?lat=40.6437&lon=-74.0736`,
      undefined,
      env,
    );
    expect(nearby.status).toBe(200);

    const board = await app.request(
      `${origin}/api/live/board?ids=200535`,
      undefined,
      env,
      {
        waitUntil: () => undefined,
        passThroughOnException: () => undefined,
        props: {},
      } as unknown as ExecutionContext,
    );
    expect(board.status).toBe(200);
    const boardBody = (await board.json()) as { monitoring?: Record<string, unknown> };
    expect(boardBody.monitoring?.["200535"]).toBeTruthy();
  });

  it("adds agency-tagged NYC Ferry alerts without dropping bus alerts", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/alert")) {
        return new Response(pb("alert.pb"), {
          headers: { "Content-Type": "application/x-protobuf" },
        });
      }
      if (url.includes("bus-alerts") || url.includes("mtagtfsfeeds")) {
        return Response.json({
          entity: [
            {
              id: "bus-1",
              alert: {
                informed_entity: [{ route_id: "SIM3C" }],
                header_text: {
                  translation: [{ text: "SIM3C delay", language: "en" }],
                },
              },
            },
          ],
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const res = await app.request(`${origin}/api/alerts?routes=SIM3C`, undefined, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      alerts: Array<{ agencyId?: string; summary: string; affectedLineRefs: string[] }>;
    };
    expect(body.alerts.some((a) => a.agencyId === "mta-nyct-sim" && a.summary.includes("SIM3C"))).toBe(
      true,
    );
    expect(body.alerts.some((a) => a.agencyId === "nyc-ferry")).toBe(true);
  });
});
