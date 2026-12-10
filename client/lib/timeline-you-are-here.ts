import { stopAllowsPickup } from "@config/stop-route-service";
import type { RouteTravelSemanticSource } from "@config/route-travel-semantic";
import { haversineMeters } from "./geo";
import type { RouteLayoutDirection, RouteLayoutStop } from "./types";

const MAX_YOU_ARE_HERE_METERS = 1.5 * 1609.344;

export function closestBoardableStopIndex(
  direction: RouteLayoutDirection,
  routeId: string,
  source: RouteTravelSemanticSource | null | undefined,
  user: { lat: number; lon: number } | null | undefined,
): number | null {
  if (!user) return null;
  const gtfsDir = direction.directionId as 0 | 1;
  let bestIndex: number | null = null;
  let bestMeters = Infinity;
  direction.stops.forEach((stop: RouteLayoutStop, index: number) => {
    const boardable = source
      ? stopAllowsPickup(source, stop.stopId, routeId, gtfsDir)
      : !stop.dropOffOnly;
    if (!boardable) return;
    const meters = haversineMeters(user.lat, user.lon, stop.lat, stop.lon);
    if (meters > MAX_YOU_ARE_HERE_METERS) return;
    if (meters < bestMeters) {
      bestMeters = meters;
      bestIndex = index;
    }
  });
  return bestIndex;
}