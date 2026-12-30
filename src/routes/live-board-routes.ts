import type { Context } from "hono";
import {
  LIVE_BOARD_VEHICLES_WAIT_MS,
  NETWORK_VEHICLES_CACHE_TTL_SECONDS,
} from "../../config/network-map";
import { STOP_MONITORING_BATCH_SIZE } from "../../config/arrivals";
import { SERVICE_WINDOW_MINUTES } from "../../config/service-window";
import { activeRoutesSoonForTravelFilter } from "../gtfs/timetable-active-travel";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { gtfsTimetable } from "../gtfs/timetable-data";
import { BROWSER_CACHE_LIVE, matchCachedResponse } from "../mta/cache";
import {
  fetchNetworkVehicles,
  NETWORK_VEHICLES_BUNDLE_CACHE_URL,
} from "../mta/network-vehicles";
import { loadStopsMonitoring, readCachedStopsMonitoring } from "./stop-monitoring-shared";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import { isAllowedBrowserRequest } from "../security/origin";
import { parseTravelDirectionFilter } from "./route-helpers";
import type { AppEnv } from "./api";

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

type VehiclesBody = {
  vehicles: unknown[];
  fetchedAt: string;
  feedStatus?: string;
};

/**
 * The agency-wide bus feed can take over 10 seconds when nothing is cached. Arrivals don't wait for
 * it: past the deadline the board says "pending" and the feed finishes into the cache.
 */
async function vehiclesWithinDeadline(c: LiveCtx): Promise<VehiclesBody> {
  const load = fetchNetworkVehicles(c.env, NETWORK_VEHICLES_CACHE_TTL_SECONDS, {
    waitUntil: (work) => c.executionCtx.waitUntil(work),
  }).then((response) => response.json() as Promise<VehiclesBody>);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LIVE_BOARD_VEHICLES_WAIT_MS);
  });
  try {
    const body = await Promise.race([load, deadline]);
    if (body) return body;
    c.executionCtx.waitUntil(load.catch(() => undefined));
    return { vehicles: [], fetchedAt: new Date().toISOString(), feedStatus: "pending" };
  } catch {
    return { vehicles: [], fetchedAt: new Date().toISOString(), feedStatus: "operator_failed" };
  } finally {
    clearTimeout(timer);
  }
}

export async function liveBoardHandler(c: LiveCtx) {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json({ error: "forbidden" }, 403);
  }

  const stopIds = parseStopIds(c.req.query("ids"));
  if (!stopIds) {
    return c.json({ error: "Provide 1 to 12 numeric stop IDs" }, 400);
  }

  const cachedStops = await readCachedStopsMonitoring(stopIds);
  const vehiclesCached = await matchCachedResponse(NETWORK_VEHICLES_BUNDLE_CACHE_URL, {
    allowStale: true,
  });
  const upstreamCost = stopIds.length - cachedStops.size + (vehiclesCached ? 0 : 1);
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

  const [vehiclesBody, monitoring, activeRoutes] = await Promise.all([
    vehiclesWithinDeadline(c),
    loadStopsMonitoring(c.env, stopIds, cachedStops),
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