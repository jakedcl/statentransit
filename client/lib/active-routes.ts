import {
  gtfsDirectionIdForTravelFilter,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "@config/route-travel-semantic";
import type { CompactNetworkVehicle } from "./types";

function vehicleCountsForFilter(
  vehicle: Pick<CompactNetworkVehicle, "route" | "directionId">,
  filter: TravelDirectionFilter,
  geo?: RouteTravelSemanticSource,
): boolean {
  if (filter === "all") return true;
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return true;
  if (vehicle.directionId !== 0 && vehicle.directionId !== 1) return false;
  if (geo?.routeDirectionPatterns?.[vehicle.route]) {
    return (
      semanticDirectionForRouteGtfs(geo, vehicle.route, vehicle.directionId) ===
      wanted
    );
  }
  return vehicle.directionId === wanted;
}

/**
 * Routes to draw in color: those with a live vehicle in the vehicles feed, plus those the
 * timetable says have a departure in the next 30 minutes (server `/api/routes/active`, every
 * route). Either source may be unknown (`null`, not loaded or failed); with both unknown
 * there is no answer yet (`null`) and the map draws every line normally.
 */
export function computeActiveRoutes(
  vehicles: ReadonlyArray<Pick<CompactNetworkVehicle, "route" | "directionId">> | null,
  scheduled: ReadonlyArray<string> | null,
  filter: TravelDirectionFilter = "all",
  geo?: RouteTravelSemanticSource,
): Set<string> | null {
  if (!vehicles && !scheduled) return null;
  const active = new Set<string>();
  for (const v of vehicles ?? []) {
    if (vehicleCountsForFilter(v, filter, geo)) active.add(v.route);
  }
  for (const r of scheduled ?? []) active.add(r);
  return active;
}

export function sameRouteSet(
  a: ReadonlySet<string> | null,
  b: ReadonlySet<string> | null,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const r of a) if (!b.has(r)) return false;
  return true;
}