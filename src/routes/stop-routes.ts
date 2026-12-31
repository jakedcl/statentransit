import { parseOptionalAtParam } from "../security/query-params";
import { isScheduleReliableForDate } from "../gtfs/schedule-coverage";
import { gtfsSchedule } from "../gtfs/schedule-data";
import type { StopInfoPayload } from "../mta/types";
import { mergeStopArrivalsWithSchedule } from "../mta/stop-arrivals-merge";
import type { StopMonitoringPayload } from "../mta/types";
import type { Context } from "hono";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import {
  buildStopInfoUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture } from "../mta/load-fixture";
import { parseStopInfoResponse } from "../mta/route-shape";
import { STOP_MONITORING_BATCH_SIZE } from "../../config/arrivals";
import { stopInfoCacheKey, stopMonitoringCacheKey } from "../upstream/cache-keys";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import {
  cachedStopMonitoring,
  loadStopsMonitoring,
  readCachedStopsMonitoring,
} from "./stop-monitoring-shared";
import { jsonResponse } from "./route-helpers";
import type { AppEnv } from "./api";

type StopCtx = Context<AppEnv>;
type StopIdCtx = Context<AppEnv, "/stops/:stopId">;
type StopMonitoringCtx = Context<AppEnv, "/stops/:stopId/monitoring">;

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

  const at = c.req.query("at");
  if (at !== undefined) {
    const parsed = parseOptionalAtParam(at);
    if (!at || !parsed.ok || !isScheduleReliableForDate(gtfsSchedule, parsed.date)) {
      return c.json({ error: "invalid_at" }, 400);
    }
    const now = parsed.date;
    const responseTimestamp = now.toISOString();
    const fetchedAt = new Date().toISOString();
    const monitoring: Record<string, StopMonitoringPayload> = {};
    for (const stopCode of unique) {
      monitoring[stopCode] = {
        stopCode, responseTimestamp, fetchedAt, cacheAgeSeconds: null, alerts: [],
        arrivals: mergeStopArrivalsWithSchedule([], stopCode, responseTimestamp, now),
        canceledTripIds: [],
      };
    }
    return c.json(monitoring, 200, { "Cache-Control": "no-store" });
  }

  const cached = await readCachedStopsMonitoring(unique);
  const blocked = await gateMtaLiveTraffic(c, unique.length - cached.size);
  if (blocked) return blocked;

  const monitoring = await loadStopsMonitoring(c.env, unique, cached);
  return c.json(monitoring, 200, { "Cache-Control": "no-store" });
}

export async function stopMonitoringHandler(c: StopMonitoringCtx) {
  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  const useV2 = c.req.query("cancellation") !== "0";
  const everyBus = c.req.query("buses") === "all";
  const needsUpstream = !(await matchCachedResponse(
    stopMonitoringCacheKey(stopId, useV2, everyBus),
  ));
  const blocked = await gateMtaLiveTraffic(c, needsUpstream ? 1 : 0);
  if (blocked) return blocked;
  return cachedStopMonitoring(c.env, stopId, useV2, { everyBus });
}

export async function stopInfoHandler(c: StopIdCtx) {
  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  const needsUpstream = !(await matchCachedResponse(stopInfoCacheKey(stopId)));
  const blocked = await gateMtaLiveTraffic(c, needsUpstream ? 1 : 0);
  if (blocked) return blocked;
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
    // A live MTA outage should not 500: the client treats that as "SimBus is busy"
    // and hides the feed notice. The committed stop catalog still has the name.
    const stop = gtfsSchedule.stops?.[stopId];
    if (stop) {
      const payload: StopInfoPayload = {
        id: stopId,
        code: stopId,
        name: stop.name,
        lat: stop.lat,
        lon: stop.lon,
        direction: null,
        routes: [],
      };
      return jsonResponse(payload, {
        "Cache-Control": "no-store",
        "X-Data-Source": "schedule",
      });
    }
    throw err;
  }
}
