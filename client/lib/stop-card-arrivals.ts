import {
  assertArrivalsDisplayable,
  dedupeArrivals,
  preferLiveOverScheduled,
} from "@config/arrival-identity";
import { MAX_ARRIVALS_PER_ROUTE } from "@config/arrivals";
import { isInRouteScope } from "@config/scope";
import {
  arrivalBoardableAtStop,
  arrivalDropsOffAtStop,
  type StopRouteServiceSource,
} from "@config/stop-route-service";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import type { StopArrival, StopMonitoringPayload } from "./types";

export { MAX_ARRIVALS_PER_ROUTE };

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

/**
 * Scoped arrivals for a stop card: scope, identity dedupe, per-route cap, identity guard.
 * Buses to board, or with `dropOff`, buses letting riders off that way.
 */
export function scopedStopArrivals(
  data: StopMonitoringPayload | null | undefined,
  highlightRoute?: string,
  service?: StopRouteServiceSource & { stopId?: string },
  dropOff?: TravelDirectionFilter,
): StopArrival[] {
  if (!data) return [];
  let list = data.arrivals.filter((a) => isInRouteScope(a.routeShortName));
  if (highlightRoute) {
    list = list.filter((a) => a.routeShortName === highlightRoute);
  }
  if (service?.stopId) {
    list = list.filter((a) =>
      dropOff
        ? arrivalDropsOffAtStop(a, service.stopId!, dropOff, service)
        : arrivalBoardableAtStop(a, service.stopId!, service),
    );
  }
  const deduped = dedupeArrivals(list, { onDuplicate: preferLiveOverScheduled });
  const capped = capArrivalsPerRoute(deduped);
  assertArrivalsDisplayable(capped);
  return capped;
}