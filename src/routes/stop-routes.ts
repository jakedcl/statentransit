import type { Context } from "hono";
import { cachedFetch } from "../mta/cache";
import {
  buildStopInfoUrl,
  buildStopMonitoringUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture } from "../mta/load-fixture";
import { parseStopMonitoringResponse } from "../mta/parse-siri";
import { mergeStopArrivalsWithSchedule } from "../mta/stop-arrivals-merge";
import { parseStopInfoResponse } from "../mta/route-shape";
import { filterArrivalsToScope } from "../../config/scope";
import { STOP_MONITORING_BATCH_SIZE } from "../../config/arrivals";
import type { StopMonitoringPayload } from "../mta/types";
import { stopInfoCacheKey, stopMonitoringCacheKey } from "../mta/api-cache-keys";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import { jsonResponse } from "./route-helpers";
import type { AppEnv } from "./api";

type StopCtx = Context<AppEnv>;
type StopIdCtx = Context<AppEnv, "/stops/:stopId">;
type StopMonitoringCtx = Context<AppEnv, "/stops/:stopId/monitoring">;

function cachedStopMonitoring(
  env: AppEnv["Bindings"],
  stopId: string,
  useV2: boolean,
): Promise<Response> {
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopMonitoringUrl(monitoringRef, useV2);
  const fixtureKey = `${url.pathname}:${monitoringRef}`;

  // Same canonical key for the single-stop and batch routes.
  return cachedFetch(new Request(stopMonitoringCacheKey(stopId, useV2)), async () => {
    const { data, source, fetchedAt } = await fetchMtaJson(env, url, fixtureKey, loadFixture);
    const parsed = parseStopMonitoringResponse(data, stopId);
    const merged = mergeStopArrivalsWithSchedule(
      parsed.arrivals,
      stopId,
      parsed.responseTimestamp,
      new Date(parsed.responseTimestamp),
      parsed.alerts,
    );
    const payload: StopMonitoringPayload = {
      stopCode: stopId,
      responseTimestamp: parsed.responseTimestamp,
      fetchedAt,
      cacheAgeSeconds: null,
      arrivals: filterArrivalsToScope(merged),
      alerts: parsed.alerts,
    };
    return jsonResponse(payload, { "X-Data-Source": source });
  });
}

export async function stopsMonitoringBatchHandler(c: StopCtx) {
  const raw = c.req.query("ids");
  const ids = raw?.split(",").map((id) => id.trim()) ?? [];
  if (
    ids.length === 0 ||
    ids.length > STOP_MONITORING_BATCH_SIZE ||
    ids.some((id) => !/^\d+$/.test(id))
  ) {
    return c.json({ error: "Provide 1 to 12 numeric stop IDs" }, 400);
  }
  const unique = [...new Set(ids)];

  // Each stop can cost an upstream MTA fetch, so charge the shared live-traffic quota per stop.
  const blocked = await gateMtaLiveTraffic(c, unique.length);
  if (blocked) return blocked;

  const entries = await Promise.all(unique.map(async (id) => {
    try {
      const response = await cachedStopMonitoring(c.env, id, true);
      return [id, response.ok ? (await response.json() as StopMonitoringPayload) : null] as const;
    } catch {
      return [id, null] as const;
    }
  }));
  return c.json(Object.fromEntries(entries), 200, { "Cache-Control": "no-store" });
}

export async function stopMonitoringHandler(c: StopMonitoringCtx) {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  return cachedStopMonitoring(c.env, stopId, c.req.query("cancellation") !== "0");
}

export async function stopInfoHandler(c: StopIdCtx) {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopInfoUrl(monitoringRef);
  const fixtureKey = url.pathname;

  const cacheRequest = new Request(stopInfoCacheKey(stopId));
  try {
    return await cachedFetch(cacheRequest, async () => {
      const { data, source, fetchedAt } = await fetchMtaJson(
        c.env,
        url,
        fixtureKey,
        loadFixture,
      );
      const payload = parseStopInfoResponse(data, fetchedAt);
      return jsonResponse(payload, { "X-Data-Source": source });
    });
  } catch (err) {
    // An unknown stop is "not found", not a server fault: MTA answers either a 4xx or a
    // 200 with a null body (which our parser reports as "Invalid stop response").
    if (
      err instanceof Error &&
      (/^MTA API 4\d\d/.test(err.message) || err.message === "Invalid stop response")
    ) {
      return c.json({ error: "stop_not_found" }, 404);
    }
    throw err;
  }
}
