import { dedupeArrivals } from "@config/arrival-identity";
import { isInRouteScope } from "@config/scope";
import { MAX_ARRIVALS_PER_ROUTE } from "./stop-card-arrivals";
import type { StopArrival, StopMonitoringPayload } from "./types";

export function mergeMapStopArrivals(
  payloads: StopMonitoringPayload[],
): Map<string, StopArrival[]> {
  const arrivals = payloads
    .flatMap((payload) => payload.arrivals)
    .filter((arrival) => isInRouteScope(arrival.routeShortName))
    .sort(
      (a, b) =>
        (a.minutesAway ?? Infinity) - (b.minutesAway ?? Infinity) ||
        a.routeShortName.localeCompare(b.routeShortName),
    );

  const unique = dedupeArrivals(arrivals);
  const byRoute = new Map<string, StopArrival[]>();
  for (const arrival of unique) {
    const rows = byRoute.get(arrival.routeShortName) ?? [];
    if (rows.length >= MAX_ARRIVALS_PER_ROUTE) continue;
    rows.push(arrival);
    byRoute.set(arrival.routeShortName, rows);
  }
  return byRoute;
}