import type { Context } from "hono";
import { BROWSER_CACHE_LIVE, cachedFetch, matchCachedResponse } from "../mta/cache";
import {
  buildAgencyRoutesUrl,
  buildVehicleMonitoringUrl,
  fetchMtaJson,
  normalizeLineRef,
} from "../mta/client";
import { loadFixture, usingFixtureMode } from "../mta/load-fixture";
import {
  parseAgencyRoutes,
  parseVehicleMonitoringResponse,
} from "../mta/parse-siri";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { isScheduleReliableForDate } from "../gtfs/schedule-coverage";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { SERVICE_WINDOW_MINUTES } from "../../config/service-window.ts";
import { activeRoutesSoonForTravelFilter } from "../gtfs/timetable-active-travel.ts";
import { gtfsTimetable } from "../gtfs/timetable-data";
import { isInRouteScope, sortSimRouteShortNames } from "../../config/scope";
import type { AgencyRoute, VehicleMonitoringPayload } from "../mta/types";
import {
  agencyRoutesCacheKey,
  vehicleMonitoringCacheKey,
} from "../upstream/cache-keys";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import { parseOptionalAtParam } from "../security/query-params";
import {
  jsonResponse,
  parseCommuteDirection,
  parseTravelDirectionFilter,
} from "./route-helpers.ts";
import type { AppEnv } from "./api";

type RouteCtx = Context<AppEnv>;
type RouteVehiclesCtx = Context<AppEnv, "/routes/:routeRef/vehicles">;
type AgencyRoutesCtx = Context<AppEnv, "/agencies/:agencyId/routes">;

export function routesStatusHandler(c: RouteCtx) {
  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }
  const now = atParsed.date;
  const commute = parseCommuteDirection(c.req.query("direction"));
  const scheduleReliable = isScheduleReliableForDate(gtfsSchedule, now);
  const routes = scheduleReliable
    ? computeAllRouteStatuses(now, commute)
    : [];
  return c.json({
    timezone: "America/New_York",
    asOf: now.toISOString(),
    scheduleBuiltAt: gtfsSchedule.builtAt,
    scheduleReliable,
    direction: commute ?? "all",
    routes,
  });
}

/** Routes with a scheduled departure in the service window (any SIM route, not just favorites). */
export function routesActiveHandler(c: RouteCtx) {
  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }
  const now = atParsed.date;
  const travelDirection = parseTravelDirectionFilter(
    c.req.query("travelDirection"),
  );
  const scheduleSource = {
    stops: gtfsSchedule.stops,
    routeDirectionStops: gtfsSchedule.routeDirectionStops,
    routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
  };
  return c.json({
    asOf: now.toISOString(),
    windowMinutes: SERVICE_WINDOW_MINUTES,
    travelDirection,
    routes: activeRoutesSoonForTravelFilter(
      gtfsTimetable,
      scheduleSource,
      travelDirection,
      now,
      SERVICE_WINDOW_MINUTES,
    ),
  });
}

export async function routeVehiclesHandler(c: RouteVehiclesCtx) {
  const routeRef = decodeURIComponent(c.req.param("routeRef"));
  const lineRef = normalizeLineRef(routeRef);
  const url = buildVehicleMonitoringUrl(lineRef);
  const fixtureKey = `${url.pathname}:${lineRef}`;

  const cacheRequest = new Request(vehicleMonitoringCacheKey(lineRef));
  const needsUpstream = !(await matchCachedResponse(cacheRequest));
  const blocked = await gateMtaLiveTraffic(c, needsUpstream ? 1 : 0);
  if (blocked) return blocked;
  try {
    return await cachedFetch(cacheRequest, async () => {
      try {
        const { data, source, fetchedAt } = await fetchMtaJson(
          c.env,
          url,
          fixtureKey,
          loadFixture,
        );
        const parsed = parseVehicleMonitoringResponse(data);
        const payload: VehicleMonitoringPayload = {
          lineRef: parsed.lineRef || lineRef,
          responseTimestamp: parsed.responseTimestamp,
          fetchedAt,
          cacheAgeSeconds: null,
          vehicles: parsed.vehicles,
          alerts: parsed.alerts,
        };
        return jsonResponse(payload, { "X-Data-Source": source });
      } catch (err) {
        if (!usingFixtureMode(c.env)) throw err;
        const fetchedAt = new Date().toISOString();
        const payload: VehicleMonitoringPayload = {
          lineRef,
          responseTimestamp: fetchedAt,
          fetchedAt,
          cacheAgeSeconds: null,
          vehicles: [],
          alerts: [],
        };
        return jsonResponse(payload, { "X-Data-Source": "fixture-empty" });
      }
    }, 25, { browserCacheControl: BROWSER_CACHE_LIVE });
  } catch {
    // A live MTA failure is an operator outage, not "SimBus is busy".
    const fetchedAt = new Date().toISOString();
    const payload: VehicleMonitoringPayload = {
      lineRef,
      responseTimestamp: fetchedAt,
      fetchedAt,
      cacheAgeSeconds: null,
      vehicles: [],
      alerts: [],
      feedStatus: "operator_failed",
    };
    return jsonResponse(payload, {
      "Cache-Control": "no-store",
      "X-Data-Source": "unavailable",
    });
  }
}

export async function agencyRoutesHandler(c: AgencyRoutesCtx) {
  const agencyId = decodeURIComponent(c.req.param("agencyId"));
  const url = buildAgencyRoutesUrl(agencyId);
  const queryRaw = c.req.query("q");
  const query = queryRaw?.toLowerCase().trim().replace(/\s+/g, " ");
  if (query && query.length > 80) {
    return c.json({ error: "q too long (max 80 characters)" }, 400);
  }

  const cacheRequest = new Request(agencyRoutesCacheKey(agencyId, query));
  const needsUpstream = !(await matchCachedResponse(cacheRequest));
  const blocked = await gateMtaLiveTraffic(c, needsUpstream ? 1 : 0);
  if (blocked) return blocked;
  return cachedFetch(cacheRequest, async () => {
    if (usingFixtureMode(c.env)) {
      const simRoutes: AgencyRoute[] = sortSimRouteShortNames(
        Object.keys(gtfsSchedule.routeDirectionStops ?? {}).filter(isInRouteScope),
      ).map((shortName) => ({
        id: `MTA NYCT_${shortName}`,
        shortName,
        longName: `${shortName} (fixture)`,
        color: "00933C",
        textColor: "FFFFFF",
        agencyId: "MTA NYCT",
      }));
      const filtered = query
        ? simRoutes.filter(
            (r) =>
              r.shortName.toLowerCase().includes(query) ||
              r.longName.toLowerCase().includes(query),
          )
        : simRoutes;
      return jsonResponse({ routes: filtered, fetchedAt: new Date().toISOString() });
    }

    const { data, source, fetchedAt } = await fetchMtaJson(
      c.env,
      url,
      url.pathname,
      loadFixture,
    );
    let routes = parseAgencyRoutes(data);
    if (query) {
      routes = routes.filter(
        (r) =>
          r.shortName.toLowerCase().includes(query) ||
          r.longName.toLowerCase().includes(query) ||
          r.id.toLowerCase().includes(query),
      );
    }
    return jsonResponse({ routes, fetchedAt }, { "X-Data-Source": source });
  });
}
