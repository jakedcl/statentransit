import { isInRouteScope } from "@config/scope";
import { normalizeTripId } from "@config/arrival-identity";
import { simbusPlannerConfig } from "@config/planner";
import { dayStart, departures, type Departure, type Net } from "@planner";
import { scheduleThroughLabel } from "./about-coverage";
import type { StopArrival } from "./types";

export const LATER_STEP_HOURS = 4;
export const LATER_MAX_HOURS = 12;

const HOUR_MS = 3_600_000;
const TIME_ZONE = simbusPlannerConfig.timeZone;
const SIM_FEED = "mta-nyct-sim";

export type LaterDeparturesResult = {
  arrivals: StopArrival[];
  scheduleEnded: boolean;
  coverageLabel: string | null;
};

export function nextLaterHours(current: number): number {
  return Math.min(LATER_MAX_HOURS, Math.max(0, current) + LATER_STEP_HOURS);
}

/** SIM feed end as YYYYMMDD, or null when the net has no SIM coverage date. */
export function simCoverageYmd(net: Net): string | null {
  const through = net.feeds[SIM_FEED]?.through;
  if (!through) return null;
  const ymd = through.replaceAll("-", "");
  return /^\d{8}$/.test(ymd) ? ymd : null;
}

export function simCoverageLabel(net: Net): string | null {
  return scheduleThroughLabel(simCoverageYmd(net));
}

/**
 * Last instant later rows may use. The through date is a service day, so trips
 * after midnight still belong to that day.
 */
export function simCoverageEndMs(net: Net): number | null {
  const ymd = simCoverageYmd(net);
  if (!ymd) return null;
  return dayStart(ymd, TIME_ZONE) + 30 * HOUR_MS;
}

export function tripIdOfDeparture(departure: Departure): string {
  const index = Number(departure.key.slice(departure.key.lastIndexOf(".") + 1));
  const id = departure.pattern.trips[index]?.[3];
  return id && id.trim() ? id : departure.key;
}

function directionOf(dir: string): 0 | 1 | null {
  if (dir === "0" || dir === "1") return Number(dir) as 0 | 1;
  return null;
}

function arrivalTimeMs(arrival: {
  expectedArrivalTime?: string | null;
  aimedArrivalTime?: string | null;
}): number | null {
  const iso = arrival.expectedArrivalTime ?? arrival.aimedArrivalTime;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Latest time already on screen for each route. Routes with no row start from now. */
export function lastShownByRoute(
  arrivals: ReadonlyArray<{
    routeShortName: string;
    expectedArrivalTime?: string | null;
    aimedArrivalTime?: string | null;
  }>,
  nowMs: number,
): Map<string, number> {
  const last = new Map<string, number>();
  for (const arrival of arrivals) {
    const ms = arrivalTimeMs(arrival);
    if (ms == null) continue;
    const prev = last.get(arrival.routeShortName);
    if (prev == null || ms > prev) last.set(arrival.routeShortName, ms);
  }
  if (last.size === 0) last.set("", nowMs);
  return last;
}

function scheduledArrival(departure: Departure, nowMs: number): StopArrival {
  const tripId = tripIdOfDeparture(departure);
  const iso = new Date(departure.at).toISOString();
  const short = departure.route.short;
  return {
    lineRef: `MTA NYCT_${short}`,
    routeShortName: short,
    directionId: directionOf(departure.pattern.dir),
    destinationName: departure.pattern.sign,
    expectedArrivalTime: null,
    aimedArrivalTime: iso,
    minutesAway: Math.max(0, Math.round((departure.at - nowMs) / 60_000)),
    distanceFromStopMeters: null,
    numberOfStopsAway: null,
    proximityText: null,
    occupancy: null,
    trackingState: "scheduled",
    vehicleRecordedAtTime: null,
    vehicleRef: null,
    tripId,
    sources: {
      schedule: {
        tripId,
        headsign: departure.pattern.sign,
        aimedArrivalTime: iso,
      },
    },
    schedulePunctuality: null,
    scheduleDeltaMinutes: null,
    observationAgeSeconds: null,
  };
}

/**
 * Scheduled departures after the rows already shown, out to `hours` from now.
 * One stop page can cover several stop IDs, so the same trip is kept once.
 */
export function laterScheduledArrivals(opts: {
  net: Net;
  stopIds: readonly string[];
  hours: number;
  nowMs: number;
  shown: ReadonlyArray<{
    routeShortName: string;
    tripId?: string | null;
    expectedArrivalTime?: string | null;
    aimedArrivalTime?: string | null;
  }>;
  canceledTripIds?: readonly string[];
}): LaterDeparturesResult {
  const hours = Math.min(LATER_MAX_HOURS, Math.max(0, opts.hours));
  const coverageEnd = simCoverageEndMs(opts.net);
  const coverageLabel = simCoverageLabel(opts.net);
  const horizon = opts.nowMs + hours * HOUR_MS;
  const to = coverageEnd == null ? horizon : Math.min(horizon, coverageEnd);
  const scheduleEnded = coverageEnd != null && horizon >= coverageEnd;

  const seen = new Set<string>();
  for (const arrival of opts.shown) {
    const id = normalizeTripId(arrival.tripId);
    if (id) seen.add(id);
  }
  for (const tripId of opts.canceledTripIds ?? []) {
    const id = normalizeTripId(tripId);
    if (id) seen.add(id);
  }

  const lastByRoute = lastShownByRoute(opts.shown, opts.nowMs);
  const fallbackAfter = lastByRoute.get("") ?? opts.nowMs;
  const best = new Map<string, { at: number; arrival: StopArrival }>();

  if (hours > 0) {
    for (const stopId of opts.stopIds) {
      const from = opts.nowMs;
      if (to < from) continue;
      for (const departure of departures(opts.net, null, TIME_ZONE, stopId, from, to)) {
        if (departure.canceled) continue;
        const short = departure.route.short;
        if (!isInRouteScope(short)) continue;
        const after = lastByRoute.get(short) ?? fallbackAfter;
        if (departure.at <= after) continue;
        const tripId = normalizeTripId(tripIdOfDeparture(departure)) ?? tripIdOfDeparture(departure);
        if (seen.has(tripId)) continue;
        const prev = best.get(tripId);
        if (prev && prev.at <= departure.at) continue;
        best.set(tripId, { at: departure.at, arrival: scheduledArrival(departure, opts.nowMs) });
      }
    }
  }

  const arrivals = [...best.values()]
    .sort((a, b) => a.at - b.at)
    .map((row) => row.arrival);
  return { arrivals, scheduleEnded, coverageLabel };
}
