import { filterArrivalsToScope } from "../../config/scope";
import { isScheduleReliableForDate, scheduleCoverageFromBundle } from "../gtfs/schedule-coverage";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { gtfsTimetable } from "../gtfs/timetable-data";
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

/**
 * Schedule-only rows when the live MTA call failed. Not written to the live cache.
 * `null` when the committed schedule cannot describe today.
 */
export function scheduleOnlyStopMonitoring(
  stopId: string,
  now: Date = new Date(),
): StopMonitoringPayload | null {
  if (!isScheduleReliableForDate(gtfsSchedule, now)) return null;
  const responseTimestamp = now.toISOString();
  return {
    stopCode: stopId,
    responseTimestamp,
    fetchedAt: responseTimestamp,
    cacheAgeSeconds: null,
    arrivals: filterArrivalsToScope(
      mergeStopArrivalsWithSchedule([], stopId, responseTimestamp, now),
    ),
    alerts: [],
    canceledTripIds: [],
    live: "unavailable",
  };
}

function scheduleFallbackResponse(stopId: string): Response | null {
  const payload = scheduleOnlyStopMonitoring(stopId);
  if (!payload) return null;
  return jsonResponse(payload, {
    "Cache-Control": "no-store",
    "X-Data-Source": "schedule",
  });
}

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
  ).catch((error: unknown) => {
    // everyBus has no schedule equivalent: it lists live vehicles only.
    if (everyBus) throw error;
    const fallback = scheduleFallbackResponse(stopId);
    if (fallback) return fallback;
    throw error;
  });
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

/**
 * Arrivals for each stop. A live MTA failure returns schedule-only rows when the
 * timetable is reliable; `null` only when there is no reliable schedule either.
 */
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
        if (response.ok) {
          return [id, (await response.json()) as StopMonitoringPayload] as const;
        }
        return [id, scheduleOnlyStopMonitoring(id)] as const;
      } catch {
        return [id, scheduleOnlyStopMonitoring(id)] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

// Warm the failure path at startup. Workers freeze the clock until the first request,
// so this uses a weekday inside the committed coverage.
{
  const start = scheduleCoverageFromBundle(gtfsSchedule).coverageStartYmd;
  const warmNow = new Date(
    `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}T17:00:00.000Z`,
  );
  while (warmNow.getUTCDay() !== 3) warmNow.setUTCDate(warmNow.getUTCDate() + 1);
  const busiest = Object.entries(gtfsTimetable.t)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 12);
  for (const [stopId] of busiest) scheduleOnlyStopMonitoring(stopId, warmNow);
}
