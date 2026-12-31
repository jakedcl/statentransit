import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { scheduleCoverageFromBundle } from "../src/gtfs/schedule-coverage";
import { DOWNTOWN_HUB } from "../config/downtown-hub.data";
import type { StopMonitoringPayload } from "../src/mta/types";
import app from "../src/index";

const origin = "https://statentransit.test";
const env = {} as Parameters<typeof app.request>[2];

describe("batched stop monitoring", () => {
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
  afterEach(() => vi.unstubAllGlobals());

  it("previews scheduled trips without reading or writing the live cache", async () => {
    const { coverageStartYmd } = scheduleCoverageFromBundle(gtfsSchedule);
    const at = coverageStartYmd.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") + "T16:00:00.000Z";
    const id = DOWNTOWN_HUB.nearStopId;
    const url = origin + "/api/stops/monitoring?ids=" + id + "&at=";
    const response = await app.request(url + at, undefined, env);
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, StopMonitoringPayload>;
    expect(body[id].responseTimestamp).toBe(at);
    expect(body[id].arrivals.length).toBeGreaterThan(0);
    for (const row of body[id].arrivals) {
      expect(row.trackingState).toBe("scheduled");
      expect(Date.parse(row.aimedArrivalTime!)).toBeGreaterThanOrEqual(Date.parse(at));
    }
    expect(match).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
    for (const invalid of ["", "invalid", "2000-01-01"]) {
      expect((await app.request(url + invalid, undefined, env)).status).toBe(400);
    }
  });

  it("returns successful stops and a schedule fallback for failures, sharing the single-stop cache", async () => {
    const single = await app.request(origin + "/api/stops/200535/monitoring", undefined, env);
    expect(single.status).toBe(200);
    const oneStop = await single.json();

    const response = await app.request(
      origin + "/api/stops/monitoring?ids=200535,999999,200535",
      undefined,
      env,
    );
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, StopMonitoringPayload | null>;
    expect(body["200535"]).toEqual(oneStop);
    expect(body["999999"]?.live).toBe("unavailable");
    expect(body["999999"]?.arrivals.every((row) => row.trackingState !== "live")).toBe(true);
    const cachedStops = put.mock.calls.filter(([r]) => r.url.includes("/stop-monitoring/"));
    expect(cachedStops).toHaveLength(1);

    const second = await app.request(origin + "/api/stops/200535/monitoring", undefined, env);
    expect(second.headers.get("X-Cache")).toBe("HIT");
  });

  it("?buses=all lists every live bus, cached apart from the capped list", async () => {
    type Body = { arrivals: Array<{ vehicleRef: string | null; trackingState: string }> };
    const get = async (query: string) =>
      (await (
        await app.request(origin + "/api/stops/200535/monitoring" + query, undefined, env)
      ).json()) as Body;
    const capped = await get("");
    const all = await get("?buses=all");
    const refs = all.arrivals.map((a) => a.vehicleRef);
    expect(all.arrivals.some((a) => a.trackingState === "scheduled")).toBe(false);
    for (const a of capped.arrivals) if (a.vehicleRef) expect(refs).toContain(a.vehicleRef);
    expect(await get("")).toEqual(capped);
  });

  it("charges the live-traffic quota once per unique stop and sends Retry-After when limited", async () => {
    const buckets = new Map<string, { count: number }>();
    const quotaMatch = vi.fn(async (request: Request) => {
      const hit = buckets.get(request.url);
      return hit ? new Response(JSON.stringify(hit)) : stored.get(request.url)?.clone();
    });
    const quotaPut = vi.fn(async (request: Request, response: Response) => {
      if (request.url.includes("/ratelimit/live/mta-nyct-sim/")) {
        buckets.set(request.url, (await response.clone().json()) as { count: number });
      } else stored.set(request.url, response.clone());
    });
    vi.stubGlobal("caches", { default: { match: quotaMatch, put: quotaPut } });

    const ok = await app.request(
      origin + "/api/stops/monitoring?ids=200535,203614,200535",
      undefined,
      env,
    );
    expect(ok.status).toBe(200);
    expect([...buckets.values()]).toEqual([{ count: 2 }]);

    const warm = await app.request(
      origin + "/api/stops/monitoring?ids=200535,203614,200535",
      undefined,
      env,
    );
    expect(warm.status).toBe(200);
    expect([...buckets.values()]).toEqual([{ count: 2 }]);

    const [key] = [...buckets.keys()];
    buckets.set(key, { count: 179 });
    for (const url of [...stored.keys()]) {
      if (url.includes("/stop-monitoring/")) stored.delete(url);
    }
    const limited = await app.request(
      origin + "/api/stops/monitoring?ids=200535,203614",
      undefined,
      env,
    );
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
  });

  it("rejects an oversized or malformed list without reading stop data", async () => {
    for (const ids of ["", "200535,,200536", "not-a-stop", Array(13).fill("200535").join(",")]) {
      const response = await app.request(origin + "/api/stops/monitoring?ids=" + ids, undefined, env);
      expect(response.status).toBe(400);
    }
    expect(match).not.toHaveBeenCalled();
  });
});
