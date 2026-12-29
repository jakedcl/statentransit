import { isOnStatenIsland } from "@config/borough";
import {
  stopAllowsDropoff,
  stopAllowsPickup,
  type StopRouteServiceSource,
} from "@config/stop-route-service";
import type { RouteLayoutDirection } from "./types";

export type RouteStopSections = {
  /** Indexes into `direction.stops`, in riding order. */
  pickup: number[];
  dropoff: number[];
  /** Points on the highway the bus passes without stopping. */
  passing: number[];
};

/**
 * One direction's stops as a rider uses them: where to get on, then where to get off.
 * `null` until pickup/drop-off data is loaded, or when a line has only one kind.
 */
export function routeStopSections(
  direction: RouteLayoutDirection,
  routeId: string | undefined,
  service: StopRouteServiceSource | null | undefined,
): RouteStopSections | null {
  const dir = direction.directionId;
  if (!routeId || (dir !== 0 && dir !== 1)) return null;
  if (!service?.routeDirectionBoardStops?.[routeId] || !service.routeDirectionAlightStops?.[routeId]) {
    return null;
  }
  const sections: RouteStopSections = { pickup: [], dropoff: [], passing: [] };
  direction.stops.forEach((stop, index) => {
    const on = stopAllowsPickup(service, stop.stopId, routeId, dir);
    const off = stopAllowsDropoff(service, stop.stopId, routeId, dir);
    if (on && off) {
      // A few stops allow both; on the arriving side of the water they are for getting off.
      const arriving = isOnStatenIsland(stop.lat, stop.lon) === (dir === 1);
      sections[arriving ? "dropoff" : "pickup"].push(index);
    } else if (on) sections.pickup.push(index);
    else if (off) sections.dropoff.push(index);
    else sections.passing.push(index);
  });
  return sections.pickup.length && sections.dropoff.length ? sections : null;
}
