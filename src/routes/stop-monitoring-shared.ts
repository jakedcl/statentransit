import { filterArrivalsToScope } from "../../config/scope";
import { BROWSER_CACHE_LIVE, cachedFetch, matchCachedResponse } from "../mta/cache";
import { stopMonitoringCacheKey } from "../upstream/cache-keys";
import {
  buildStopMonitoringUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture } from "../mta/load-fixture";
import { parseStopMonitoringResponse } from "../mta/parse-siri";
import {
  canceledTripIdsAtStop,
  mergeStopArrivalsWithSchedule,
} from "../mta/stop-arrivals-merge";
import type { StopMonitoringPayload } from "../mta/types";
import type { AppEnv } from "./api";
import { jsonResponse } from "./route-helpers";

export function cachedStopMonitoring(
  env: AppEnv["Bindings"],
  stopId: string,
  useV2: boolean,
  opts?: {
    /** Every live bus headed to the stop: no per-route cap and no timetable rows. */
    everyBus?: boolean;
    /** The caller just looked and nothing is cached. */
    knownMiss?: boolean;
  },
): Promise<Response> {
  const everyBus = opts?.everyBus ?? false;
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopMonitoringUrl(monitoringRef, useV2);
  const fixtureKey = `${url.pathname}:${monitoringRef}`;

  // Same canonical key for the single-stop, batch and live board routes.
  return cachedFetch(
    new Request(stopMonitoringCacheKey(stopId, useV2, everyBus)),
    async () => {
      const { data, source, fetchedAt } = await fetchMtaJson(
        env,
        url,
        fixtureKey,
        loadFixture,
      );
      const parsed = parseStopMonitoringResponse(data, stopId);
      const now = new Date(parsed.responseTimestamp);
      const arrivals = everyBus
        ? parsed.arrivals
        : mergeStopArrivalsWithSchedule(
            parsed.arrivals,
            stopId,
            parsed.responseTimestamp,
            now,
            parsed.alerts,
          );
      const payload: StopMonitoringPayload = {
        stopCode: stopId,
        responseTimestamp: parsed.responseTimestamp,
        fetchedAt,
        cacheAgeSeconds: null,
        arrivals: filterArrivalsToScope(arrivals),
        alerts: parsed.alerts,
        canceledTripIds: canceledTripIdsAtStop(parsed.arrivals, stopId, now),
      };
      return jsonResponse(payload, { "X-Data-Source": source });
    },
    25,
    { browserCacheControl: BROWSER_CACHE_LIVE, knownMiss: opts?.knownMiss },
  );
}

/**
 * Stops with a fresh cached answer. Read once and hand to `loadStopsMonitoring`: Workers Free allows
 * 50 fetches and cache calls per request, and a cold 12-stop board that reads twice goes over.
 */
export async function readCachedStopsMonitoring(
  stopIds: string[],
): Promise<Map<string, Response>> {
  const cached = new Map<string, Response>();
  await Promise.all(
    stopIds.map(async (id) => {
      const hit = await matchCachedResponse(stopMonitoringCacheKey(id, true));
      if (hit) cached.set(id, hit);
    }),
  );
  return cached;
}

/** Arrivals for each stop; `null` where the MTA call failed. */
export async function loadStopsMonitoring(
  env: AppEnv["Bindings"],
  stopIds: string[],
  cached: Map<string, Response>,
): Promise<Record<string, StopMonitoringPayload | null>> {
  const entries = await Promise.all(
    stopIds.map(async (id) => {
      try {
        const response =
          cached.get(id) ?? (await cachedStopMonitoring(env, id, true, { knownMiss: true }));
        return [id, response.ok ? ((await response.json()) as StopMonitoringPayload) : null] as const;
      } catch {
        return [id, null] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}
