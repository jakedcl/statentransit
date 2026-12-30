import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_AGENCY_ID, getAgency } from "../config/agencies";
import app from "../src/index";
import { stopMonitoringCacheKey } from "../src/upstream/cache-keys";
import {
  agencyLiveRateLimitNamespace,
  gateAgencyLiveTraffic,
} from "../src/security/upstream-gate";
import { rateLimitByIp } from "../src/security/rate-limit";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];
const FERRY_AGENCY_ID = "nyc-ferry";

describe("per-agency upstream isolation", () => {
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

  it("keys live rate-limit buckets by registry agency id", () => {
    expect(agencyLiveRateLimitNamespace(DEFAULT_AGENCY_ID)).toBe(
      `live/${DEFAULT_AGENCY_ID}`,
    );
    expect(agencyLiveRateLimitNamespace(FERRY_AGENCY_ID)).not.toBe(
      agencyLiveRateLimitNamespace(DEFAULT_AGENCY_ID),
    );
  });

  it("ferry cache entries cannot overwrite MTA stop monitoring", async () => {
    const mta = await app.request(
      origin + "/api/stops/200535/monitoring",
      undefined,
      env,
    );
    expect(mta.status).toBe(200);
    const mtaBody = await mta.json();

    const ferryKey = stopMonitoringCacheKey("200535", true, false, FERRY_AGENCY_ID);
    stored.set(
      ferryKey,
      new Response(JSON.stringify({ poisoned: true }), {
        headers: { "Content-Type": "application/json" },
      }),
    );

    const again = await app.request(
      origin + "/api/stops/200535/monitoring",
      undefined,
      env,
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(mtaBody);
    expect(again.headers.get("X-Cache")).toBe("HIT");
  });

  it("exhausting the ferry live bucket does not throttle MTA bus data", async () => {
    const ip = "203.0.113.40";
    const ferry = getAgency(FERRY_AGENCY_ID);
    const req = new Request(origin + "/api/live/board", {
      headers: { "CF-Connecting-IP": ip },
    });

    for (let i = 0; i < ferry.liveRateLimitPerMinute; i++) {
      const allowed = await rateLimitByIp(req, {
        limit: ferry.liveRateLimitPerMinute,
        windowSeconds: 60,
        namespace: agencyLiveRateLimitNamespace(FERRY_AGENCY_ID),
      });
      expect(allowed.ok).toBe(true);
    }
    const ferryBlocked = await rateLimitByIp(req, {
      limit: ferry.liveRateLimitPerMinute,
      windowSeconds: 60,
      namespace: agencyLiveRateLimitNamespace(FERRY_AGENCY_ID),
    });
    expect(ferryBlocked.ok).toBe(false);

    const ferryGate = await gateAgencyLiveTraffic(
      {
        req: { raw: req },
        header: () => undefined,
        json: (body: unknown, status: number) =>
          new Response(JSON.stringify(body), { status }),
      } as never,
      FERRY_AGENCY_ID,
      1,
    );
    expect(ferryGate?.status).toBe(429);

    const mta = await app.request(
      origin + "/api/stops/200535/monitoring",
      { headers: { "CF-Connecting-IP": ip } },
      env,
    );
    expect(mta.status).toBe(200);
    const payload = (await mta.json()) as { stopCode: string };
    expect(payload.stopCode).toBe("200535");

    const ferrySchedule = await app.request(
      origin +
        "/api/schedule/departures?stopId=sif:stgeorge&limit=3&at=2026-12-30T12:10:00.000Z",
      { headers: { "CF-Connecting-IP": ip } },
      env,
    );
    expect(ferrySchedule.status).toBe(200);
  });

  it("exhausting the MTA live bucket does not break SI Ferry schedule", async () => {
    const ip = "203.0.113.42";
    const mtaAgency = getAgency(DEFAULT_AGENCY_ID);
    const req = new Request(origin + "/api/stops/monitoring", {
      headers: { "CF-Connecting-IP": ip },
    });
    const filled = await rateLimitByIp(req, {
      limit: mtaAgency.liveRateLimitPerMinute,
      windowSeconds: 60,
      namespace: agencyLiveRateLimitNamespace(DEFAULT_AGENCY_ID),
      cost: mtaAgency.liveRateLimitPerMinute,
    });
    expect(filled.ok).toBe(true);

    const mta = await app.request(
      origin + "/api/stops/200535/monitoring",
      { headers: { "CF-Connecting-IP": ip } },
      env,
    );
    expect(mta.status).toBe(429);

    const ferrySchedule = await app.request(
      origin +
        "/api/schedule/departures?stopId=sif:stgeorge&limit=3&at=2026-12-30T12:10:00.000Z",
      { headers: { "CF-Connecting-IP": ip } },
      env,
    );
    expect(ferrySchedule.status).toBe(200);
    const body = (await ferrySchedule.json()) as { agencyId: string };
    expect(body.agencyId).toBe("nyc-dot-siferry");
  });

  it("MTA live quota stays on the MTA agency bucket", async () => {
    const buckets = new Map<string, { count: number }>();
    vi.stubGlobal("caches", {
      default: {
        match: async (request: Request) => {
          const hit = buckets.get(request.url);
          return hit
            ? new Response(JSON.stringify(hit))
            : stored.get(request.url)?.clone();
        },
        put: async (request: Request, response: Response) => {
          if (request.url.includes("/ratelimit/")) {
            buckets.set(
              request.url,
              (await response.clone().json()) as { count: number },
            );
          } else {
            stored.set(request.url, response.clone());
          }
        },
      },
    });

    const ok = await app.request(
      origin + "/api/stops/200535/monitoring",
      { headers: { "CF-Connecting-IP": "203.0.113.41" } },
      env,
    );
    expect(ok.status).toBe(200);
    const keys = [...buckets.keys()];
    expect(keys.some((k) => k.includes(`/ratelimit/live/${DEFAULT_AGENCY_ID}/`))).toBe(
      true,
    );
    expect(keys.some((k) => k.includes(`/ratelimit/live/${FERRY_AGENCY_ID}/`))).toBe(
      false,
    );
    expect(keys.some((k) => k.includes("/ratelimit/mta-live/"))).toBe(false);
  });
});
