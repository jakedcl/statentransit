import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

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

describe("GET /api/schedule/departures PATH", () => {
  beforeEach(() => {
    stubCaches();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns scheduled WTC departures without calling upstream", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("PATH schedule must not hit the network");
    });
    vi.stubGlobal("fetch", fetchMock);
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=path:place_WTC&limit=3&at=2027-01-05T12:50:00.000Z&headsign=Newark`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      agencyId: string;
      mode: string;
      stopId: string;
      stopName: string;
      departures: Array<{ status: string; headsign: string; destinationStopId: string }>;
    };
    expect(body.agencyId).toBe("path");
    expect(body.mode).toBe("rail");
    expect(body.stopId).toBe("path:place_WTC");
    expect(body.stopName).toBe("World Trade Center");
    expect(body.departures).toHaveLength(3);
    expect(body.departures.every((d) => d.status === "scheduled")).toBe(true);
    expect(body.departures.every((d) => d.headsign === "Newark")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.headers.get("X-Cache")).toBe("MISS");

    const cached = await app.request(
      `${origin}/api/schedule/departures?stopId=path:place_WTC&limit=3&at=2027-01-05T12:50:00.000Z&headsign=Newark`,
      undefined,
      env,
    );
    expect(cached.headers.get("X-Cache")).toBe("HIT");
  });

  it("accepts short station codes and direction filters", async () => {
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=path:WTC&direction=path:HOB&limit=2&at=2027-01-05T12:50:00.000Z`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      destinationStopId: string;
      departures: Array<{ destinationStopId: string; headsign: string }>;
    };
    expect(body.destinationStopId).toBe("path:place_HOB");
    expect(body.departures.every((d) => d.destinationStopId === "path:place_HOB")).toBe(true);
    expect(body.departures.every((d) => d.headsign === "Hoboken")).toBe(true);
  });

  it("rejects unknown PATH stations", async () => {
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=path:nowhere`,
      undefined,
      env,
    );
    expect(res.status).toBe(404);
  });
});

describe("PATH failure isolation", () => {
  beforeEach(() => {
    stubCaches();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps bus and ferry endpoints working when PATH is queried", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("panynj.gov") || url.includes("PATH_GTFS")) {
        throw new Error("PATH upstream must stay off the request path");
      }
      if (url.includes("bus-alerts") || url.includes("mtagtfsfeeds")) {
        return Response.json({ entity: [] });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const pathRes = await app.request(
      `${origin}/api/schedule/departures?stopId=path:place_WTC&limit=2&at=2027-01-05T12:50:00.000Z`,
      undefined,
      env,
    );
    expect(pathRes.status).toBe(200);

    const siferry = await app.request(
      `${origin}/api/schedule/departures?stopId=sif:stgeorge&limit=2&at=2026-12-30T12:10:00.000Z`,
      undefined,
      env,
    );
    expect(siferry.status).toBe(200);

    const health = await app.request(`${origin}/api/health`, undefined, env);
    expect(health.status).toBe(200);
    const healthBody = (await health.json()) as {
      agencies: { path?: { ok: boolean } };
    };
    expect(healthBody.agencies.path?.ok).toBe(true);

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
  });
});
