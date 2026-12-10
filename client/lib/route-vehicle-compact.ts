import type { CompactNetworkVehicle, VehiclePosition } from "./types";

/** Reverse of `routeVehicleToCompact` for views that need full vehicle rows. */
export function compactNetworkVehicleToPosition(
  v: CompactNetworkVehicle,
): VehiclePosition {
  return {
    vehicleRef: v.id,
    tripId: v.tripId ?? null,
    lineRef: v.lineRef,
    routeShortName: v.route,
    directionId: v.directionId,
    destinationName: v.direction?.trim() || v.route,
    lat: v.lat,
    lon: v.lon,
    bearing: v.bearing,
    currentStopName: null,
    numberOfStopsAway: null,
    distanceFromStopMeters: null,
    proximityText: null,
    nextStopId: v.nextStopId,
    minutesAway: null,
    occupancy: v.occupancy ? { summary: v.occupancy } : null,
    trackingState: "live",
    observationAgeSeconds: null,
  };
}

export function routeVehiclesFromNetworkFeed(
  routeId: string,
  vehicles: readonly CompactNetworkVehicle[] | null,
  fetchedAt: string | null,
): import("./types").VehicleMonitoringPayload | null {
  if (!vehicles) return null;
  const rows = vehicles
    .filter((v) => v.route === routeId)
    .map(compactNetworkVehicleToPosition);
  const ts = fetchedAt ?? new Date().toISOString();
  return {
    lineRef: `MTA NYCT_${routeId}`,
    responseTimestamp: ts,
    fetchedAt: ts,
    vehicles: rows,
    alerts: [],
  };
}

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