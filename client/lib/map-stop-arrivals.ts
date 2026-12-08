import { isInRouteScope } from "@config/scope";
import { MAX_ARRIVALS_PER_ROUTE } from "./stop-card-arrivals";
import type { StopArrival, StopMonitoringPayload } from "./types";

const ARRIVAL_BUCKET_MS = 30_000;

function arrivalKey(arrival: StopArrival): string {
  const tripId = arrival.tripId && arrival.tripId !== "null" ? arrival.tripId : null;
  const identity = tripId ?? arrival.vehicleRef;
  const expectedMs = arrival.expectedArrivalTime ? Date.parse(arrival.expectedArrivalTime) : NaN;
  if (!identity) {
    return JSON.stringify([
      arrival.routeShortName,
      arrival.destinationName.trim().toLowerCase(),
      arrival.minutesAway,
    ]);
  }
  const time = Number.isFinite(expectedMs)
    ? Math.round(expectedMs / ARRIVAL_BUCKET_MS)
    : arrival.minutesAway;
  return JSON.stringify([arrival.routeShortName, tripId ? "trip" : "vehicle", identity, time]);
}

export function mergeMapStopArrivals(
  payloads: StopMonitoringPayload[],
): Map<string, StopArrival[]> {
  const arrivals = payloads
    .flatMap((payload) => payload.arrivals)
    .filter((arrival) => isInRouteScope(arrival.routeShortName))
    .sort((a, b) =>
      (a.minutesAway ?? Infinity) - (b.minutesAway ?? Infinity) ||
      a.routeShortName.localeCompare(b.routeShortName),
    );

  const seen = new Set<string>();
  const byRoute = new Map<string, StopArrival[]>();
  for (const arrival of arrivals) {
    const key = arrivalKey(arrival);
    if (seen.has(key)) continue;
    seen.add(key);
    const rows = byRoute.get(arrival.routeShortName) ?? [];
    if (rows.length >= MAX_ARRIVALS_PER_ROUTE) continue;
    rows.push(arrival);
    byRoute.set(arrival.routeShortName, rows);
  }
  return byRoute;
}
