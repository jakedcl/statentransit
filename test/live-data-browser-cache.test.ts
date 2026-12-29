import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNetworkVehicles, fetchRouteVehicles, fetchStopMonitoring } from "../client/lib/api";
import app from "../src/index";

const env = {} as Parameters<typeof app.request>[2];

describe("live data never sits in the browser's cache", () => {
  beforeEach(() => {
    const stored = new Map<string, Response>();
    vi.stubGlobal("caches", {
      default: {
        // Production behavior: Cloudflare's Browser Cache TTL rewrites max-age on a cache read.
        match: async (request: Request) => {
          const hit = stored.get(request.url)?.clone();
          if (!hit) return undefined;
          const headers = new Headers(hit.headers);
          headers.set("Cache-Control", "public, max-age=14400");
          return new Response(hit.body, { status: hit.status, headers });
        },
        put: async (request: Request, response: Response) => {
          stored.set(request.url, response.clone());
        },
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(["/api/vehicles", "/api/stops/200535/monitoring", "/api/routes/SIM3C/vehicles"])(
    "%s says no-store, first time and from cache",
    async (path) => {
      for (let i = 0; i < 2; i++) {
        const response = await app.request(`https://statentransit.test${path}`, undefined, env);
        expect(response.status).toBe(200);
        expect(response.headers.get("X-Cache")).toBeTruthy();
        expect(response.headers.get("Cache-Control")).toBe("no-store");
      }
    },
  );

  it("the app skips copies a browser already saved", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ vehicles: [], arrivals: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchNetworkVehicles();
    await fetchRouteVehicles("SIM3C");
    await fetchStopMonitoring("200535").catch(() => undefined);
    expect(fetchMock.mock.calls.map(([, init]) => init?.cache)).toEqual(["no-store", "no-store", "no-store"]);
  });
});
