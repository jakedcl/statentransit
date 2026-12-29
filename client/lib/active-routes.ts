import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import type { RouteTravelSemanticSource } from "@config/route-travel-semantic";
import { filterNetworkVehicles } from "./map-travel-direction";
import type { CompactNetworkVehicle } from "./types";

/**
 * Routes to draw in color: those with a live vehicle in the vehicles feed, plus those the
 * timetable says have a departure in the service window (server `/api/routes/active`, every
 * route). Either source may be unknown (`null`, not loaded or failed); with both unknown
 * there is no answer yet (`null`) and the map draws every line normally.
 *
 * Counts exactly the buses the map draws for `filter`, including ones with no known
 * direction, so a bus on the map never has a grey line.
 */
export function computeActiveRoutes(
  vehicles: ReadonlyArray<Pick<CompactNetworkVehicle, "route" | "directionId">> | null,
  scheduled: ReadonlyArray<string> | null,
  filter: TravelDirectionFilter = "all",
  geo?: RouteTravelSemanticSource,
): Set<string> | null {
  if (!vehicles && !scheduled) return null;
  const active = new Set<string>();
  for (const v of filterNetworkVehicles([...(vehicles ?? [])], filter, geo)) active.add(v.route);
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