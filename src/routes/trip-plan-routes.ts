import { Hono } from "hono";
import {
  dropDominatedCandidates,
  findNearestScopedStopToPoint,
  noStopsNearbyEnd,
  pickBoardStopsForMonitoring,
  rankTripCandidates,
  relaxDestWalkIfNeeded,
  TRIP_DEST_WALK_MAX_MILES,
  TRIP_ORIGIN_WALK_MAX_MILES,
  type TripPlanCandidate,
} from "../../config/trip-planner";
import { isInSimServiceArea } from "../../config/sim-service-area";
import { filterArrivalsToScope } from "../../config/scope";
import { cachedFetch } from "../mta/cache";
import {
  buildStopMonitoringUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture, usingFixtureMode } from "../mta/load-fixture";
import { parseStopMonitoringResponse } from "../mta/parse-siri";
import { findNextTripService, runningTripDirections } from "../gtfs/trip-plan-service";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { isScheduleReliableForDate } from "../gtfs/schedule-coverage";
import { nextWaitMinutesForRoute } from "../gtfs/trip-plan-wait";
import { nextScheduledDepartures } from "../gtfs/timetable";
import { gtfsTimetable } from "../gtfs/timetable-data";
import { isAllowedBrowserRequest } from "../security/origin";
import {
  parseLatParam,
  parseLonParam,
  parseOptionalAtParam,
} from "../security/query-params";
import { rateLimitByIp, retryAfterSeconds } from "../security/rate-limit";
import { tripPlanMonitoringCacheKey } from "../upstream/cache-keys";
import type { StopArrival } from "../mta/types";
import type { AppEnv } from "./api";

const trip = new Hono<AppEnv>();

const MONITOR_BOARD_STOPS = 5;
const MAX_OPTIONS = 8;
const SCHEDULED_DEPARTURES_PER_OPTION = 3;

const NO_GOOD_ROUTE_MESSAGE =
  "No good direct SIM route to this destination";

export type TripPlanOption = TripPlanCandidate & {
  waitMinutes: number | null;
  /** "live" when the wait comes from SIRI; "scheduled" when no grounded wait exists (numbers stay null). */
  waitSource: "live" | "scheduled";
  totalMinutesEstimate: number | null;
  /**
   * Next timetable departures (ISO) from the board stop. Only set when there is
   * no live wait; never used to derive waitMinutes/totalMinutesEstimate.
   */
  scheduledDepartures?: string[];
  nextArrivals: StopArrival[];
  boardLat: number;
  boardLon: number;
  alightLat: number;
  alightLon: number;
  pathCoords: Array<{ lat: number; lon: number; name: string }>;
};

trip.get("/plan", async (c) => {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json({ error: "forbidden" }, 403);
  }
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 40,
    windowSeconds: 60,
    namespace: "trip-plan",
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json({ error: "rate_limited", retryAfter }, 429);
  }

  const startLatParsed = parseLatParam(c.req.query("startLat"));
  const startLonParsed = parseLonParam(c.req.query("startLon"));
  const endLatParsed = parseLatParam(c.req.query("endLat"));
  const endLonParsed = parseLonParam(c.req.query("endLon"));
  if (
    !startLatParsed.ok ||
    !startLonParsed.ok ||
    !endLatParsed.ok ||
    !endLonParsed.ok
  ) {
    const bad = (
      !startLatParsed.ok
        ? startLatParsed
        : !startLonParsed.ok
          ? startLonParsed
          : !endLatParsed.ok
            ? endLatParsed
            : endLonParsed
    ) as Extract<typeof startLatParsed, { ok: false }>;
    return c.json({ error: "invalid_coords", message: bad.message }, 400);
  }
  const startLat = startLatParsed.value;
  const startLon = startLonParsed.value;
  const endLat = endLatParsed.value;
  const endLon = endLonParsed.value;
  if (
    !isInSimServiceArea(startLat, startLon) ||
    !isInSimServiceArea(endLat, endLon)
  ) {
    return c.json(
      {
        error: "out_of_service_area",
        message:
          "Start and destination must be within the NYC service area (Manhattan, Brooklyn, Staten Island).",
      },
      400,
    );
  }

  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }
  const now = atParsed.date;
  const scheduleReliable = isScheduleReliableForDate(gtfsSchedule, now);
  const runningByDirection = scheduleReliable
    ? runningTripDirections(gtfsSchedule, now)
    : new Map();

  const rawCandidates = relaxDestWalkIfNeeded(
    gtfsSchedule,
    startLat,
    startLon,
    endLat,
    endLon,
    scheduleReliable ? { runningByDirection } : {},
  );
  const candidates = dropDominatedCandidates(rawCandidates);

  if (!candidates.length) {
    const allDayCandidates = relaxDestWalkIfNeeded(
      gtfsSchedule,
      startLat,
      startLon,
      endLat,
      endLon,
    );
    const reason = allDayCandidates.length ? "not_running" : "no_stops_nearby";
    const nextServiceAt =
      scheduleReliable && allDayCandidates.length
        ? findNextTripService(gtfsSchedule, allDayCandidates, now)?.toISOString() ?? null
        : null;
    const nearestOrigin = findNearestScopedStopToPoint(
      gtfsSchedule,
      startLat,
      startLon,
    );
    const nearestDestination = findNearestScopedStopToPoint(
      gtfsSchedule,
      endLat,
      endLon,
    );
    const whichEnd =
      scheduleReliable && reason === "no_stops_nearby"
        ? noStopsNearbyEnd(gtfsSchedule, startLat, startLon, endLat, endLon)
        : undefined;
    return c.json({
      asOf: now.toISOString(),
      scheduleBuiltAt: gtfsSchedule.builtAt,
      scheduleReliable,
      options: [],
      noGoodRoute: true,
      reason: scheduleReliable ? reason : "schedule_unavailable",
      nextServiceAt,
      message: NO_GOOD_ROUTE_MESSAGE,
      noStopsNearbyEnd: whichEnd,
      nearestOriginStop: nearestOrigin,
      nearestDestinationStop: nearestDestination,
      limits: {
        originWalkMaxMiles: TRIP_ORIGIN_WALK_MAX_MILES,
        destWalkMaxMiles: TRIP_DEST_WALK_MAX_MILES,
        monitoredBoardStops: MONITOR_BOARD_STOPS,
      },
    });
  }

  const boardStops = pickBoardStopsForMonitoring(
    rankTripCandidates(candidates),
    MONITOR_BOARD_STOPS,
  );
  const arrivalsByStop = new Map<string, StopArrival[]>();

  await Promise.all(
    boardStops.map(async (stopId) => {
      const monitoringRef = `MTA_${stopId}`;
      const url = buildStopMonitoringUrl(monitoringRef, true);
      const fixtureKey = `${url.pathname}:${monitoringRef}`;
      const cacheRequest = new Request(
        tripPlanMonitoringCacheKey(stopId),
      );
      try {
        const response = await cachedFetch(cacheRequest, async () => {
          const { data } = await fetchMtaJson(
            c.env,
            url,
            fixtureKey,
            loadFixture,
          );
          const parsed = parseStopMonitoringResponse(data, stopId);
          const arrivals = filterArrivalsToScope(parsed.arrivals);
          return new Response(JSON.stringify(arrivals), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=25",
            },
          });
        }, 25);
        const arrivals = (await response.json()) as StopArrival[];
        arrivalsByStop.set(stopId, arrivals);
      } catch {
        if (usingFixtureMode(c.env)) {
          arrivalsByStop.set(stopId, []);
        }
      }
    }),
  );

  const waitFor = (row: TripPlanCandidate) => nextWaitMinutesForRoute(
    arrivalsByStop.get(row.boardStopId) ?? [],
    row.routeShortName,
  );
  const ranked = rankTripCandidates(candidates, waitFor).slice(0, MAX_OPTIONS);
  const stops = gtfsSchedule.stops ?? {};
  const options: TripPlanOption[] = ranked.map((row) => {
    const arrivals = arrivalsByStop.get(row.boardStopId) ?? [];
    const routeArrivals = arrivals
      .filter((a) => a.routeShortName?.toUpperCase() === row.routeShortName)
      .slice(0, 3);
    const wait = waitFor(row);
    const total =
      wait === null
        ? null
        : row.walkToMinutes + wait + row.rideMinutesEstimate + row.walkFromMinutes;
    const board = stops[row.boardStopId];
    const alight = stops[row.alightStopId];
    const pathCoords = row.pathStopIds
      .map((id) => stops[id])
      .filter(Boolean)
      .map((s) => ({ lat: s!.lat, lon: s!.lon, name: s!.name }));
    return {
      ...row,
      patternStopIds: row.patternStopIds,
      waitMinutes: wait,
      waitSource: wait === null ? "scheduled" : "live",
      totalMinutesEstimate: total,
      ...(wait === null
        ? {
            scheduledDepartures: nextScheduledDepartures(
              gtfsTimetable,
              row.boardStopId,
              row.routeShortName,
              row.directionId,
              now,
              SCHEDULED_DEPARTURES_PER_OPTION,
            ),
          }
        : {}),
      nextArrivals: routeArrivals,
      boardLat: board?.lat ?? 0,
      boardLon: board?.lon ?? 0,
      alightLat: alight?.lat ?? 0,
      alightLon: alight?.lon ?? 0,
      pathCoords,
    };
  });

  return c.json({
    asOf: now.toISOString(),
    scheduleBuiltAt: gtfsSchedule.builtAt,
    scheduleReliable,
    options,
    limits: {
      originWalkMaxMiles: TRIP_ORIGIN_WALK_MAX_MILES,
      destWalkMaxMiles: TRIP_DEST_WALK_MAX_MILES,
      monitoredBoardStops: MONITOR_BOARD_STOPS,
      waitSource:
        "Live SIRI only. Options without live data are marked scheduled and carry no wait; they list scheduledDepartures from the static timetable instead.",
      rideTimeEstimate:
        "Rough segment guess from stop count — not from GTFS times.",
    },
  });
});

export { trip };