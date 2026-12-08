import { isInRouteScope } from "@config/scope";
import type { StopArrival, StopMonitoringPayload } from "./types";

/** Every scoped arrival for a stop card, in MTA visit order (already sorted server-side). */
export function scopedStopArrivals(
  data: StopMonitoringPayload | null | undefined,
  highlightRoute?: string,
): StopArrival[] {
  if (!data) return [];
  let list = data.arrivals.filter((a) => isInRouteScope(a.routeShortName));
  if (highlightRoute) {
    list = list.filter((a) => a.routeShortName === highlightRoute);
  }
  return list;
}