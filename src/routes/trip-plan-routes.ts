import { Hono } from "hono";
import { DEFAULT_ROUTE_SHORTCUTS } from "../../config/favorites";
import {
  findTripPlanCandidates,
  pickBoardStopsForMonitoring,
  rankTripCandidates,
  type TripPlanCandidate,
} from "../../config/trip-planner";
import { cachedFetch } from "../mta/cache";
import {
  buildStopMonitoringUrl,
  fetchMtaJson,
} from "../mta/client";
import { loadFixture, usingFixtureMode } from "../mta/load-fixture";
import { parseStopMonitoringResponse } from "../mta/parse-siri";
import { computeRouteStatusFromBundle } from "../gtfs/route-status-core";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { nextWaitMinutesForRoute } from "../gtfs/trip-plan-wait";
import { isAllowedBrowserRequest } from "../security/origin";
import { rateLimitByIp } from "../security/rate-limit";
import type { StopArrival } from "../mta/types";
import type { AppEnv } from "./api";

const trip = new Hono<AppEnv>();

const MONITOR_BOARD_STOPS = 5;
const MAX_OPTIONS = 8;

export type TripPlanOption = TripPlanCandidate & {
  waitMinutes: number | null;
  totalMinutesEstimate: number | null;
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
    limit: 20,
    windowSeconds: 60,
    namespace: "trip-plan",
  });
  if (!limited.ok) {
    return c.json({ error: "rate_limited", retryAfter: limited.retryAfter }, 429);
  }

  const startLat = Number(c.req.query("startLat"));
  const startLon = Number(c.req.query("startLon"));
  const endLat = Number(c.req.query("endLat"));
  const endLon = Number(c.req.query("endLon"));
  if (
    !Number.isFinite(startLat) ||
    !Number.isFinite(startLon) ||
    !Number.isFinite(endLat) ||
    !Number.isFinite(endLon)
  ) {
    return c.json({ error: "startLat, startLon, endLat, endLon required" }, 400);
  }

  const now = c.req.query("at") ? new Date(c.req.query("at")!) : new Date();
  const runningByDirection = new Map<string, Set<number>>();
  for (const shortName of DEFAULT_ROUTE_SHORTCUTS) {
    const dirs = new Set<number>();
    for (const directionId of [0, 1]) {
      const status = computeRouteStatusFromBundle(
        gtfsSchedule,
        shortName,
        now,
        directionId,
      );
      if (status.running) dirs.add(directionId);
    }
    if (dirs.size) runningByDirection.set(shortName, dirs);
  }

  const candidates = findTripPlanCandidates(
    gtfsSchedule,
    startLat,
    startLon,
    endLat,
    endLon,
    { runningByDirection },
  );

  if (!candidates.length) {
    return c.json({
      asOf: now.toISOString(),
      options: [],
      limits: {
        walkRadiusMiles: 0.5,
        monitoredBoardStops: MONITOR_BOARD_STOPS,
        note:
          "No SIM express stop pairs within ½ mile of both ends while routes are in service. Ferry terminals and some neighborhoods may be farther than ½ mi from SIM stops — try a nearer intersection or a GTFS stop name.",
      },
    });
  }

  const boardStops = pickBoardStopsForMonitoring(candidates, MONITOR_BOARD_STOPS);
  const arrivalsByStop = new Map<string, StopArrival[]>();

  await Promise.all(
    boardStops.map(async (stopId) => {
      const monitoringRef = `MTA_${stopId}`;
      const url = buildStopMonitoringUrl(monitoringRef, true);
      const fixtureKey = `${url.pathname}:${monitoringRef}`;
      const cacheRequest = new Request(
        `https://statentransit.internal/trip-plan/monitoring/${stopId}`,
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
          return new Response(JSON.stringify(parsed.arrivals), {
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

  const waitByBoard = new Map<string, number | null>();
  for (const row of candidates) {
    if (waitByBoard.has(row.boardStopId)) continue;
    const arrivals = arrivalsByStop.get(row.boardStopId) ?? [];
    waitByBoard.set(
      row.boardStopId,
      nextWaitMinutesForRoute(arrivals, row.routeShortName),
    );
  }

  const ranked = rankTripCandidates(candidates, waitByBoard).slice(0, MAX_OPTIONS);
  const stops = gtfsSchedule.stops ?? {};
  const options: TripPlanOption[] = ranked.map((row) => {
    const arrivals = arrivalsByStop.get(row.boardStopId) ?? [];
    const routeArrivals = arrivals
      .filter((a) => a.routeShortName?.toUpperCase() === row.routeShortName)
      .slice(0, 3);
    const wait = waitByBoard.get(row.boardStopId) ?? null;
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
      waitMinutes: wait,
      totalMinutesEstimate: total,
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
    options,
    limits: {
      walkRadiusMiles: 0.5,
      monitoredBoardStops: MONITOR_BOARD_STOPS,
      waitSource: "live SIRI only (no per-stop timetable)",
      rideTimeEstimate:
        "Rough segment guess from stop count — not from GTFS times.",
    },
  });
});

export { trip };