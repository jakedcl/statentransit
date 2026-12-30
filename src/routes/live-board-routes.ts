import type { Context } from "hono";
import { NETWORK_VEHICLES_CACHE_TTL_SECONDS } from "../../config/network-map";
import { STOP_MONITORING_BATCH_SIZE } from "../../config/arrivals";
import { SERVICE_WINDOW_MINUTES } from "../../config/service-window";
import { activeRoutesSoonForTravelFilter } from "../gtfs/timetable-active-travel";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { gtfsTimetable } from "../gtfs/timetable-data";
import { BROWSER_CACHE_LIVE, matchCachedResponse } from "../mta/cache";
import { stopMonitoringCacheKey } from "../mta/api-cache-keys";
import {
  fetchNetworkVehicles,
  NETWORK_VEHICLES_BUNDLE_CACHE_URL,
} from "../mta/network-vehicles";
import { cachedStopMonitoringPayload } from "./stop-monitoring-shared";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import { isAllowedBrowserRequest } from "../security/origin";
import { parseTravelDirectionFilter } from "./route-helpers";
import type { AppEnv } from "./api";
import type { StopMonitoringPayload } from "../mta/types";

type LiveCtx = Context<AppEnv>;

function parseStopIds(raw: string | undefined): string[] | null {
  const ids = raw?.split(",").map((id) => id.trim()) ?? [];
  if (
    ids.length === 0 ||
    ids.length > STOP_MONITORING_BATCH_SIZE ||
    ids.some((id) => !/^\d+$/.test(id))
  ) {
    return null;
  }
  return [...new Set(ids)];
}

export async function liveBoardHandler(c: LiveCtx) {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json({ error: "forbidden" }, 403);
  }

  const stopIds = parseStopIds(c.req.query("ids"));
  if (!stopIds) {
    return c.json({ error: "Provide 1 to 12 numeric stop IDs" }, 400);
  }

  let monitoringMisses = 0;
  for (const id of stopIds) {
    if (!(await matchCachedResponse(stopMonitoringCacheKey(id, true)))) {
      monitoringMisses += 1;
    }
  }
  const vehiclesCached = await matchCachedResponse(NETWORK_VEHICLES_BUNDLE_CACHE_URL, {
    allowStale: true,
  });
  const upstreamCost = monitoringMisses + (vehiclesCached ? 0 : 1);
  const blocked = await gateMtaLiveTraffic(c, upstreamCost);
  if (blocked) return blocked;

  const travelDirection = parseTravelDirectionFilter(
    c.req.query("travelDirection"),
  );
  const includeActive = c.req.query("activeRoutes") === "1";

  const scheduleSource = {
    stops: gtfsSchedule.stops,
    routeDirectionStops: gtfsSchedule.routeDirectionStops,
    routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
  };

  const [vehiclesResponse, monitoringEntries, activeRoutes] = await Promise.all([
    fetchNetworkVehicles(c.env, NETWORK_VEHICLES_CACHE_TTL_SECONDS, {
      waitUntil: (work) => c.executionCtx.waitUntil(work),
    }),
    Promise.all(
      stopIds.map(async (id) => {
        try {
          const payload = await cachedStopMonitoringPayload(c.env, id, true);
          return [id, payload] as const;
        } catch {
          return [id, null] as const;
        }
      }),
    ),
    includeActive
      ? Promise.resolve(
          activeRoutesSoonForTravelFilter(
            gtfsTimetable,
            scheduleSource,
            travelDirection,
            new Date(),
            SERVICE_WINDOW_MINUTES,
          ),
        )
      : Promise.resolve(null),
  ]);

  const vehiclesBody = (await vehiclesResponse.json()) as {
    vehicles: unknown[];
    fetchedAt: string;
    feedStatus?: string;
    error?: string;
  };

  const monitoring = Object.fromEntries(monitoringEntries) as Record<
    string,
    StopMonitoringPayload | null
  >;

  return c.json(
    {
      asOf: new Date().toISOString(),
      vehicles: vehiclesBody.vehicles,
      vehiclesFetchedAt: vehiclesBody.fetchedAt,
      feedStatus: vehiclesBody.feedStatus ?? "ok",
      monitoring,
      activeRoutes,
    },
    200,
    { "Cache-Control": BROWSER_CACHE_LIVE },
  );
}