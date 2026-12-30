import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

describe("GET /api/schedule/departures", () => {
  const stored = new Map<string, Response>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("caches", {
      default: {
        match: async (request: Request) => stored.get(request.url)?.clone(),
        put: async (request: Request, response: Response) => {
          stored.set(request.url, response.clone());
        },
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns next St. George departures for a namespaced stop id", async () => {
    const res = await app.request(
      `${origin}/api/schedule/departures?stopId=sif:stgeorge&limit=3&at=2026-12-30T12:10:00.000Z`,
      undefined,
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      agencyId: string;
      mode: string;
      stopId: string;
      departures: Array<{ destinationStopId: string; serviceId: string }>;
    };
    expect(body.agencyId).toBe("nyc-dot-siferry");
    expect(body.mode).toBe("ferry");
    expect(body.stopId).toBe("sif:stgeorge");
    expect(body.departures).toHaveLength(3);
    expect(body.departures[0]?.destinationStopId).toBe("sif:whitehall");
    expect(
      (body.departures[0] as { status?: string } | undefined)?.status ?? "scheduled",
    ).toBe("scheduled");
    expect(res.headers.get("X-Cache")).toBe("MISS");

    const cached = await app.request(
      `${origin}/api/schedule/departures?stopId=sif:stgeorge&limit=3&at=2026-12-30T12:10:00.000Z`,
      undefined,
      env,
    );
    expect(cached.headers.get("X-Cache")).toBe("HIT");
  });

  it("rejects un-namespaced ferry ids and MTA stops", async () => {
    const bare = await app.request(
      `${origin}/api/schedule/departures?stopId=stgeorge`,
      undefined,
      env,
    );
    expect(bare.status).toBe(400);
    const mta = await app.request(
      `${origin}/api/schedule/departures?stopId=200535`,
      undefined,
      env,
    );
    expect(mta.status).toBe(400);
  });
});
