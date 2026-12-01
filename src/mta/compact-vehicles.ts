import type { VehiclePosition } from "./types";
import {
  NETWORK_MAP_ROUTE_SHORT_NAMES,
  NETWORK_VEHICLE_STALE_SECONDS,
} from "../../config/network-map";

export type CompactNetworkVehicle = {
  route: string;
  direction: string | null;
  lat: number;
  lon: number;
  bearing: number | null;
  occupancy: string | null;
  id: string | null;
};

export function toCompactVehicle(v: VehiclePosition): CompactNetworkVehicle | null {
  if (v.lat == null || v.lon == null || !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) {
    return null;
  }
  const route = v.routeShortName?.trim();
  if (!route) return null;
  if (
    NETWORK_MAP_ROUTE_SHORT_NAMES.length &&
    !NETWORK_MAP_ROUTE_SHORT_NAMES.includes(route)
  ) {
    return null;
  }
  const age = v.observationAgeSeconds;
  if (age != null && age > NETWORK_VEHICLE_STALE_SECONDS) return null;
  if (v.trackingState === "cancelled" || v.trackingState === "no_scheduled_service") {
    return null;
  }

  return {
    route,
    direction: v.destinationName?.trim() || null,
    lat: v.lat,
    lon: v.lon,
    bearing: v.bearing ?? null,
    occupancy: v.occupancy?.summary ?? null,
    id: v.vehicleRef,
  };
}

export function mergeCompactVehicles(
  batches: CompactNetworkVehicle[][],
): CompactNetworkVehicle[] {
  const seen = new Set<string>();
  const out: CompactNetworkVehicle[] = [];
  for (const batch of batches) {
    for (const v of batch) {
      const key = v.id ?? `${v.route}:${v.lat.toFixed(5)}:${v.lon.toFixed(5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(v);
    }
  }
  return out;
}