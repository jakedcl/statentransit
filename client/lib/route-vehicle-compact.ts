import type { CompactNetworkVehicle, VehiclePosition } from "./types";

/** Map a per-route vehicles API row to the compact shape the network map expects. */
export function routeVehicleToCompact(
  v: VehiclePosition,
  routeId: string,
  payloadLineRef?: string,
): CompactNetworkVehicle | null {
  const lat = v.lat;
  const lon = v.lon;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }
  const route = v.routeShortName?.trim() || routeId;
  const lineRef = v.lineRef?.trim() || payloadLineRef?.trim() || `MTA NYCT_${route}`;
  return {
    route,
    lineRef,
    directionId: v.directionId ?? null,
    direction: v.destinationName?.trim() || null,
    lat,
    lon,
    bearing: v.bearing ?? null,
    occupancy: v.occupancy?.summary ?? null,
    id: v.vehicleRef,
    tripId: v.tripId ?? null,
    nextStopId: v.nextStopId ?? null,
  };
}