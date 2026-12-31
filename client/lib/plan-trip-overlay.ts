import { ferryRouteColor } from "@config/multimodal-hubs";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import { rideView } from "./plan-trip";
import {
  ferryRideLineCoordinates,
  tripRideLineCoordinates,
} from "./trip-ride-geometry";
import type { GtfsGeoBundle } from "./types";
import type { OverlayRide, OverlayTrip } from "../shell/trip-overlay";
import type { SceneTrip } from "../shell/scene";

/** Bus rides keep the trip overlay accent; ferry rides use the shared ferry route color. */
export const TRIP_BUS_RIDE_COLOR = "#1f5fbf";

export function tripRideColor(routeShortName: string, mode: string): string {
  if (mode === "ferry" || mode === "shuttle") return ferryRouteColor(routeShortName);
  return TRIP_BUS_RIDE_COLOR;
}

function overlayRide(
  trip: SceneTrip,
  index: number,
  shapes: RouteDirectionShapes | undefined,
  geo: GtfsGeoBundle | null | undefined,
): OverlayRide {
  const ride = rideView(trip.trip, index);
  const mode = trip.trip.legs[index]?.departure.route.mode ?? "bus";
  const ferry = mode === "ferry";
  const shuttle = mode === "shuttle";
  const rideLine =
    ferry || shuttle
      ? ferryRideLineCoordinates(
          ride.routeShortName,
          {
            lat: ride.boardLat,
            lon: ride.boardLon,
            stopId: ride.boardStopId,
          },
          { lat: ride.alightLat, lon: ride.alightLon },
          geo,
        )
      : tripRideLineCoordinates(ride, shapes);
  return {
    routeShortName: ride.routeShortName,
    mode: ferry ? "ferry" : shuttle ? "shuttle" : "bus",
    color: tripRideColor(ride.routeShortName, mode),
    dashed: ferry,
    boardLat: ride.boardLat,
    boardLon: ride.boardLon,
    alightLat: ride.alightLat,
    alightLon: ride.alightLon,
    boardStopName: ride.boardStopName,
    alightStopName: ride.alightStopName,
    rideLine,
  };
}

/** Resolve every ride and walk of a planned trip for the map overlay. */
export function overlayTripFromScene(
  trip: SceneTrip,
  shapes: RouteDirectionShapes | undefined,
  geo: GtfsGeoBundle | null | undefined,
): OverlayTrip {
  return {
    id: trip.id,
    start: trip.start,
    end: trip.end,
    rides: trip.trip.legs.map((_, index) => overlayRide(trip, index, shapes, geo)),
  };
}
