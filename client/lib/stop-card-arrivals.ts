import { isInRouteScope } from "@config/scope";
import {
  arrivalBoardableAtStop,
  type StopRouteServiceSource,
} from "@config/stop-route-service";
import type { StopArrival, StopMonitoringPayload } from "./types";

/** Max upcoming buses shown per route at a stop (not a per-stop total). */
export const MAX_ARRIVALS_PER_ROUTE = 3;

/** Keep the first N visits per `routeShortName`, preserving input order. */
export function capArrivalsPerRoute(arrivals: StopArrival[]): StopArrival[] {
  const counts = new Map<string, number>();
  const out: StopArrival[] = [];
  for (const arrival of arrivals) {
    const route = arrival.routeShortName;
    const n = counts.get(route) ?? 0;
    if (n >= MAX_ARRIVALS_PER_ROUTE) continue;
    counts.set(route, n + 1);
    out.push(arrival);
  }
  return out;
}

/** Scoped arrivals for a stop card, capped per route. */
export function scopedStopArrivals(
  data: StopMonitoringPayload | null | undefined,
  highlightRoute?: string,
  service?: StopRouteServiceSource & { stopId?: string },
): StopArrival[] {
  if (!data) return [];
  let list = data.arrivals.filter((a) => isInRouteScope(a.routeShortName));
  if (highlightRoute) {
    list = list.filter((a) => a.routeShortName === highlightRoute);
  }
  if (service?.stopId) {
    list = list.filter((a) => arrivalBoardableAtStop(a, service.stopId!, service));
  }
  return capArrivalsPerRoute(list);
}