import { filterArrivalsToScope } from "../../config/scope";
import { BROWSER_CACHE_LIVE, cachedFetch } from "../mta/cache";
import { stopMonitoringCacheKey } from "../mta/api-cache-keys";
import {
  buildStopMonitoringUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture } from "../mta/load-fixture";
import { parseStopMonitoringResponse } from "../mta/parse-siri";
import { mergeStopArrivalsWithSchedule } from "../mta/stop-arrivals-merge";
import type { StopMonitoringPayload } from "../mta/types";
import type { AppEnv } from "./api";
import { jsonResponse } from "./route-helpers";

export async function cachedStopMonitoringPayload(
  env: AppEnv["Bindings"],
  stopId: string,
  useV2: boolean,
): Promise<StopMonitoringPayload | null> {
  const response = await cachedStopMonitoringResponse(env, stopId, useV2);
  if (!response.ok) return null;
  return (await response.json()) as StopMonitoringPayload;
}

function cachedStopMonitoringResponse(
  env: AppEnv["Bindings"],
  stopId: string,
  useV2: boolean,
): Promise<Response> {
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopMonitoringUrl(monitoringRef, useV2);
  const fixtureKey = `${url.pathname}:${monitoringRef}`;

  return cachedFetch(
    new Request(stopMonitoringCacheKey(stopId, useV2)),
    async () => {
      const { data, source, fetchedAt } = await fetchMtaJson(
        env,
        url,
        fixtureKey,
        loadFixture,
      );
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
    },
    25,
    { browserCacheControl: BROWSER_CACHE_LIVE },
  );
}