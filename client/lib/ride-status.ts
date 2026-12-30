import { matchesVehicle, normalizeTripId } from "@config/arrival-identity";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import { routeStopSections } from "./route-stop-sections";
import { nextStopIndex, vehicleDirectionId } from "./route-timeline";
import type {
  RouteLayoutDirection,
  RouteLayoutStop,
  StopArrival,
  VehiclePosition,
} from "./types";

/** The direction the rider's bus is running in. */
export function rideDirection(
  directions: RouteLayoutDirection[],
  vehicle: VehiclePosition,
): RouteLayoutDirection | null {
  const id = vehicleDirectionId(directions, vehicle);
  return directions.find((d) => d.directionId === id) ?? null;
}

/** Stops still ahead of the bus where a rider can get off. */
export function getOffStops(
  direction: RouteLayoutDirection,
  vehicle: VehiclePosition,
  routeId: string,
  service: StopRouteServiceSource | null | undefined,
): RouteLayoutStop[] {
  const next = Math.max(0, nextStopIndex(direction.stops, vehicle));
  const dropoff = routeStopSections(direction, routeId, service)?.dropoff;
  return direction.stops.filter(
    (_, index) => index >= next && (!dropoff || dropoff.includes(index)),
  );
}

/** The rider's own bus in the getting-off stop's live feed (same trip, not its next run). */
export function rideArrival(
  arrivals: readonly StopArrival[],
  vehicle: VehiclePosition,
  busId: string,
): StopArrival | null {
  const trip = normalizeTripId(vehicle.tripId);
  return (
    arrivals.find((a) => {
      if (!matchesVehicle(a, busId)) return false;
      const arrivalTrip = normalizeTripId(a.tripId);
      return !trip || !arrivalTrip || trip === arrivalTrip;
    }) ?? null
  );
}

export type RideStatus =
  /** On the way. The feed gives the stop count and time, so either can be missing. */
  | { kind: "riding"; stopsBefore: number | null; minutes: number | null; expectedAt: string | null }
  | { kind: "next"; minutes: number | null; expectedAt: string | null }
  /** The stop is ahead on the route map, but the live feed does not list this bus there. */
  | { kind: "unlisted" }
  | { kind: "passed" };

/**
 * Where the bus is relative to the rider's stop. Stop counts come only from the live feed: a
 * direction's stop list mixes every variant of the route, so counting its rows overstates them.
 */
export function rideStatus(
  direction: RouteLayoutDirection,
  vehicle: VehiclePosition,
  offStopId: string,
  arrival: StopArrival | null,
): RideStatus {
  const off = direction.stops.findIndex((s) => s.stopId === offStopId);
  const next = nextStopIndex(direction.stops, vehicle);
  if (off < 0 || next > off) return { kind: "passed" };
  const minutes = arrival?.minutesAway ?? null;
  const expectedAt = arrival?.expectedArrivalTime ?? null;
  if (next === off) return { kind: "next", minutes, expectedAt };
  if (!arrival) return { kind: "unlisted" };
  // The two feeds refresh separately; 0 here means the stop's feed is the newer one.
  if (arrival.numberOfStopsAway === 0) return { kind: "next", minutes, expectedAt };
  return { kind: "riding", stopsBefore: arrival.numberOfStopsAway, minutes, expectedAt };
}
