import { isInRouteScope } from "@config/scope";
import type { NearbySimStop, StopArrival, StopMonitoringPayload } from "./types";

export const NEARBY_SERVICE_SOON_MINUTES = 60;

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
  windowMinutes: number,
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

/** Earliest future expected or aimed time for scoped arrivals. */
export function stopNextServiceIso(
  payload: StopMonitoringPayload | null | undefined,
  highlightRoute?: string,
  now: Date = new Date(),
): string | null {
  if (!payload) return null;
  const nowMs = now.getTime();
  let best: string | null = null;
  let bestMs = Infinity;
  for (const a of scopedArrivals(payload.arrivals, highlightRoute)) {
    if (a.trackingState === "cancelled") continue;
    const iso = a.expectedArrivalTime ?? a.aimedArrivalTime;
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms < nowMs - 60_000) continue;
    if (ms < bestMs) {
      bestMs = ms;
      best = iso;
    }
  }
  return best;
}

export function sortNearbyStopsByService(
  stops: NearbySimStop[],
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  options: {
    monitoringLoading?: boolean;
    now?: Date;
    highlightRoute?: string;
    windowMinutes?: number;
  } = {},
): NearbySimStop[] {
  const byDistance = [...stops].sort(
    (a, b) => a.distanceMeters - b.distanceMeters,
  );
  if (options.monitoringLoading) return byDistance;

  const now = options.now ?? new Date();
  const windowMinutes = options.windowMinutes ?? NEARBY_SERVICE_SOON_MINUTES;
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
/** One payload for a card whose curb has several MTA stop ids. */
export function mergeCurbMonitoring(
  stop: Pick<NearbySimStop, "stopId" | "mergedStopIds">,
  batch: Partial<Record<string, StopMonitoringPayload | null>>,
): StopMonitoringPayload | null {
  const primary = batch[stop.stopId] ?? null;
  const extra = (stop.mergedStopIds ?? [])
    .map((id) => batch[id])
    .filter((p): p is StopMonitoringPayload => Boolean(p));
  if (!extra.length) return primary;
  const base = primary ?? extra[0]!;
  const arrivals = [primary, ...extra]
    .flatMap((p) => p?.arrivals ?? [])
    .sort((a, b) => arrivalSortMs(a) - arrivalSortMs(b));
  return { ...base, arrivals };
}

function arrivalSortMs(a: StopArrival): number {
  if (a.minutesAway != null) return Date.now() + a.minutesAway * 60_000;
  const iso = a.expectedArrivalTime ?? a.aimedArrivalTime;
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? ms : Infinity;
}
