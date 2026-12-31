import { departures, type Net } from "@planner";
import { simbusPlannerConfig } from "@config/planner";

export const ROUTE_NEXT_WINDOW_MS = 3 * 60 * 60_000;

const TIME_ZONE = simbusPlannerConfig.timeZone;

export type RouteNextTimes = {
  /** Next departure at each stop, epoch ms. Stops with none in the window are absent. */
  byStop: ReadonlyMap<string, number>;
  any: boolean;
};

type CacheEntry = {
  key: string;
  minute: number;
  value: RouteNextTimes;
};

let cache: CacheEntry | null = null;

export function minuteBucket(nowMs: number): number {
  return Math.floor(nowMs / 60_000);
}

/** A live bus headed here is the answer. The scheduled time stays hidden so the two cannot disagree. */
export function scheduledTimeForStop(
  nextAt: number | undefined,
  liveBusHeadingHere: boolean,
): number | null {
  if (liveBusHeadingHere || nextAt == null) return null;
  return nextAt;
}

/**
 * Next departure within 3 hours at each stop of one route direction.
 * One pass per direction per minute; later calls in the same minute reuse it.
 */
export function nextDeparturesForDirection(opts: {
  net: Net;
  routeId: string;
  directionId: number;
  stopIds: readonly string[];
  nowMs: number;
}): RouteNextTimes {
  const minute = minuteBucket(opts.nowMs);
  const key = `${opts.routeId}|${opts.directionId}|${opts.stopIds.join(",")}`;
  if (cache && cache.key === key && cache.minute === minute) return cache.value;

  const from = minute * 60_000;
  const to = from + ROUTE_NEXT_WINDOW_MS;
  const dir = String(opts.directionId);
  const byStop = new Map<string, number>();

  for (const stopId of opts.stopIds) {
    if (byStop.has(stopId)) continue;
    const next = departures(opts.net, null, TIME_ZONE, stopId, from, to).find(
      (departure) =>
        departure.route.short === opts.routeId &&
        departure.pattern.dir === dir &&
        !departure.canceled,
    );
    if (next) byStop.set(stopId, next.at);
  }

  const value = { byStop, any: byStop.size > 0 };
  cache = { key, minute, value };
  return value;
}

export function resetRouteNextTimesForTests(): void {
  cache = null;
}
