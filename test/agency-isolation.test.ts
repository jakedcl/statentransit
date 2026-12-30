import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_AGENCY_ID, getAgency } from "../config/agencies";
import app from "../src/index";
import { stopMonitoringCacheKey } from "../src/mta/api-cache-keys";
import { rateLimitByIp } from "../src/security/rate-limit";
import {
  isolateAgencyFailure,
  liveRateLimitNamespace,
} from "../src/security/upstream-gate";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

function stubMemoryCache() {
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

describe("per-agency cache and rate-limit isolation", () => {
  beforeEach(() => {
    stubMemoryCache();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses a distinct live bucket for each registry agency.id", () => {
    expect(liveRateLimitNamespace(DEFAULT_AGENCY_ID)).toBe(
      `${DEFAULT_AGENCY_ID}-live`,
    );
    expect(liveRateLimitNamespace("nyc-ferry")).toBe("nyc-ferry-live");
    expect(liveRateLimitNamespace(DEFAULT_AGENCY_ID)).not.toBe(
      liveRateLimitNamespace("nyc-ferry"),
    );
  });

  it("keeps MTA stop-monitoring cache keys off the ferry namespace", () => {
    const mtaKey = stopMonitoringCacheKey("200535", true);
    const ferryKey = stopMonitoringCacheKey("200535", true, false, "nyc-ferry");
    expect(mtaKey).toContain(`/agency/${DEFAULT_AGENCY_ID}/`);
    expect(ferryKey).toContain("/agency/nyc-ferry/");
    expect(mtaKey).not.toBe(ferryKey);
  });

  it("exhausting the ferry live bucket does not throttle MTA bus data", async () => {
    const ferry = getAgency("nyc-ferry");
    const req = new Request(origin + "/api/live/board", {
      headers: { "CF-Connecting-IP": "203.0.113.40" },
    });
    for (let i = 0; i < ferry.liveRateLimitPerMinute; i++) {
      const allowed = await rateLimitByIp(req, {
        limit: ferry.liveRateLimitPerMinute,
        windowSeconds: 60,
        namespace: liveRateLimitNamespace(ferry.id),
      });
      expect(allowed.ok).toBe(true);
    }
    const ferryBlocked = await rateLimitByIp(req, {
      limit: ferry.liveRateLimitPerMinute,
      windowSeconds: 60,
      namespace: liveRateLimitNamespace(ferry.id),
    });
    expect(ferryBlocked.ok).toBe(false);

    const mta = await app.request(
      origin + "/api/stops/200535/monitoring",
      { headers: { "CF-Connecting-IP": "203.0.113.40" } },
      env,
    );
    expect(mta.status).toBe(200);
    const body = (await mta.json()) as { stopCode: string };
    expect(body.stopCode).toBe("200535");
  });

  it("a ferry upstream failure does not break MTA stop monitoring", async () => {
    const ferry = await isolateAgencyFailure(async () => {
      throw new Error("nyc-ferry upstream unavailable");
    });
    expect(ferry).toEqual({ ok: false, error: "upstream" });

    const mta = await app.request(origin + "/api/stops/200535/monitoring", undefined, env);
    expect(mta.status).toBe(200);
    const body = (await mta.json()) as { stopCode: string; arrivals: unknown[] };
    expect(body.stopCode).toBe("200535");
    expect(Array.isArray(body.arrivals)).toBe(true);
  });
});
