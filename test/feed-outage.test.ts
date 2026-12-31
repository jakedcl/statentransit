import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StopMonitoringPayload } from "../src/mta/types";
import app from "../src/index";

const origin = "https://statentransit.test";

describe("feed outage schedule fallback", () => {
  const stored = new Map<string, Response>();
  const match = vi.fn(async (request: Request) => stored.get(request.url)?.clone());
  const put = vi.fn(async (request: Request, response: Response) => {
    stored.set(request.url, response.clone());
  });

  beforeEach(() => {
    stored.clear();
    match.mockClear();
    put.mockClear();
    vi.stubGlobal("caches", { default: { match, put } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns schedule rows when MTA stop monitoring fails, and does not cache them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream down", { status: 503 })),
    );
    const env = { MTA_BUSTIME_API_KEY: "test-key" } as Parameters<typeof app.request>[2];
    const response = await app.request(
      `${origin}/api/stops/200535/monitoring`,
      undefined,
      env,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as StopMonitoringPayload;
    expect(body.live).toBe("unavailable");
    expect(body.arrivals.length).toBeGreaterThan(0);
    for (const row of body.arrivals) {
      expect(row.trackingState).not.toBe("live");
    }
    expect(put.mock.calls.filter(([request]) => request.url.includes("/stop-monitoring/"))).toHaveLength(
      0,
    );

    const batch = await app.request(
      `${origin}/api/stops/monitoring?ids=200535,203614`,
      undefined,
      env,
    );
    expect(batch.status).toBe(200);
    const batchBody = (await batch.json()) as Record<string, StopMonitoringPayload | null>;
    expect(batchBody["200535"]?.live).toBe("unavailable");
    expect(batchBody["203614"]?.live).toBe("unavailable");
  });

  it("returns the catalog stop when MTA stop info fails, and does not cache it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream down", { status: 503 })),
    );
    const env = { MTA_BUSTIME_API_KEY: "test-key" } as Parameters<typeof app.request>[2];
    const response = await app.request(`${origin}/api/stops/200535`, undefined, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as { id: string; name: string; lat: number };
    expect(body.id).toBe("200535");
    expect(body.name.length).toBeGreaterThan(0);
    expect(body.lat).toBeGreaterThan(40);
    expect(put.mock.calls.filter(([request]) => request.url.includes("/stop-info/"))).toHaveLength(0);
  });

  it("returns an operator failure for route vehicles instead of a 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream down", { status: 503 })),
    );
    const env = { MTA_BUSTIME_API_KEY: "test-key" } as Parameters<typeof app.request>[2];
    const response = await app.request(
      `${origin}/api/routes/SIM3C/vehicles`,
      undefined,
      env,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as { vehicles: unknown[]; feedStatus?: string };
    expect(body.vehicles).toEqual([]);
    expect(body.feedStatus).toBe("operator_failed");
    expect(put.mock.calls.filter(([request]) => request.url.includes("/vehicle-monitoring/"))).toHaveLength(
      0,
    );
  });

  it("marks failed alert agencies instead of an empty success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("bus-alerts") || url.includes("mtagtfsfeeds") || url.includes("/alert")) {
          return new Response("nope", { status: 503 });
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );
    const env = { MTA_BUSTIME_API_KEY: "test-key" } as Parameters<typeof app.request>[2];
    const response = await app.request(`${origin}/api/alerts?routes=SIM3C`, undefined, env);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { alerts: unknown[]; failed: string[] };
    expect(body.alerts).toEqual([]);
    expect(body.failed).toEqual(["mta-nyct-sim", "nyc-ferry"]);
  });
});
