import { isInRouteScope } from "@config/scope";
import {
  NEXT_BUS_FALLBACK_MINUTES,
  SERVICE_WINDOW_MINUTES,
} from "@config/service-window";
import { formatMinutesWithUnit, formatNextServiceDetail } from "./format";
import type { NearbySimStop, StopArrival, StopMonitoringPayload } from "./types";

export { SERVICE_WINDOW_MINUTES };

export function minutesUntilArrival(
  arrival: StopArrival,
  nowMs: number,
): number | null {
  if (arrival.minutesAway != null) return arrival.minutesAway;
  const iso = arrival.expectedArrivalTime ?? arrival.aimedArrivalTime;
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return (ms - nowMs) / 60_000;
}

function scopedArrivals(
  arrivals: StopArrival[],
  highlightRoute?: string,
): StopArrival[] {
  return arrivals.filter(
    (a) =>
      isInRouteScope(a.routeShortName) &&
      (!highlightRoute || a.routeShortName === highlightRoute),
  );
}

/** Soon = live or scheduled SIM arrival within `windowMinutes`. */
export function stopHasServiceWithinMinutes(
  payload: StopMonitoringPayload,
  windowMinutes: number = SERVICE_WINDOW_MINUTES,
  now: Date = new Date(),
  highlightRoute?: string,
): boolean {
  const nowMs = now.getTime();
  for (const a of scopedArrivals(payload.arrivals, highlightRoute)) {
    if (
      a.trackingState === "cancelled" ||
      a.trackingState === "no_scheduled_service"
    ) {
      continue;
    }
    const mins = minutesUntilArrival(a, nowMs);
    if (mins != null && mins <= windowMinutes) return true;
  }
  return false;
}

/** Earliest future expected or aimed time for scoped arrivals within `withinMinutes`. */
export function stopNextServiceIso(
  payload: StopMonitoringPayload | null | undefined,
  highlightRoute?: string,
  now: Date = new Date(),
  withinMinutes: number = NEXT_BUS_FALLBACK_MINUTES,
): string | null {
  if (!payload) return null;
  const nowMs = now.getTime();
  const horizonMs = withinMinutes * 60_000;
  let best: string | null = null;
  let bestMs = Infinity;
  for (const a of scopedArrivals(payload.arrivals, highlightRoute)) {
    if (
      a.trackingState === "cancelled" ||
      a.trackingState === "no_scheduled_service"
    ) {
      continue;
    }
    const iso = a.expectedArrivalTime ?? a.aimedArrivalTime;
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms < nowMs - 60_000) continue;
    if (ms - nowMs > horizonMs) continue;
    if (ms < bestMs) {
      bestMs = ms;
      best = iso;
    }
  }
  return best;
}

/** Soonest scoped arrival within `windowMinutes`, or null when nothing qualifies. */
export function stopSoonestArrivalMinutes(
  payload: StopMonitoringPayload,
  windowMinutes: number = SERVICE_WINDOW_MINUTES,
  now: Date = new Date(),
  highlightRoute?: string,
): number | null {
  const nowMs = now.getTime();
  let best: number | null = null;
  for (const a of scopedArrivals(payload.arrivals, highlightRoute)) {
    if (
      a.trackingState === "cancelled" ||
      a.trackingState === "no_scheduled_service"
    ) {
      continue;
    }
    const mins = minutesUntilArrival(a, nowMs);
    if (mins == null || mins > windowMinutes) continue;
    if (best == null || mins < best) best = mins;
  }
  return best;
}

/**
 * Compact next-bus label for the Saved row: minutes when a bus is soon (same window as stop cards),
 * otherwise the shared clock-time phrasing used by deferred stop cards.
 */
export function stopNextServiceLabel(
  payload: StopMonitoringPayload | null | undefined,
  now: Date = new Date(),
  highlightRoute?: string,
): string | null {
  if (!payload) return null;
  if (
    stopHasServiceWithinMinutes(payload, SERVICE_WINDOW_MINUTES, now, highlightRoute)
  ) {
    const mins = stopSoonestArrivalMinutes(
      payload,
      SERVICE_WINDOW_MINUTES,
      now,
      highlightRoute,
    );
    if (mins == null) return null;
    return formatMinutesWithUnit(Math.max(0, Math.round(mins)));
  }
  const iso = stopNextServiceIso(payload, highlightRoute, now);
  if (!iso) return null;
  const detail = formatNextServiceDetail(iso, now);
  return detail || null;
}

export function sortNearbyStopsByService(
  stops: NearbySimStop[],
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  options: {
    monitoringLoading?: boolean;
    now?: Date;
    highlightRoute?: string;
    windowMinutes?: number;
    /**
     * `service` (default): stops with a bus soon first, then by distance.
     * `soonest`: by the next bus at each stop (used at the Downtown hub, where every stop is a
     * short walk and the first bus wins); stops with nothing coming go last, by distance.
     */
    order?: "service" | "soonest";
  } = {},
): NearbySimStop[] {
  const byDistance = [...stops].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  if (options.monitoringLoading) return byDistance;

  const now = options.now ?? new Date();
  if (options.order === "soonest") {
    const nextMs = new Map<string, number>();
    for (const stop of byDistance) {
      const iso = stopNextServiceIso(monitoring[stop.stopId], options.highlightRoute, now);
      nextMs.set(stop.stopId, iso ? Date.parse(iso) : Number.POSITIVE_INFINITY);
    }
    // Stable sort: equal times keep distance order.
    return byDistance.sort((a, b) => nextMs.get(a.stopId)! - nextMs.get(b.stopId)!);
  }
  const windowMinutes = options.windowMinutes ?? SERVICE_WINDOW_MINUTES;
  const soon: NearbySimStop[] = [];
  const later: NearbySimStop[] = [];

  for (const stop of byDistance) {
    const data = monitoring[stop.stopId];
    if (data === undefined || data === null) {
      soon.push(stop);
      continue;
    }
    if (
      stopHasServiceWithinMinutes(data, windowMinutes, now, options.highlightRoute)
    ) {
      soon.push(stop);
    } else {
      later.push(stop);
    }
  }

  return [...soon, ...later];
}