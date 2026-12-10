import { vehicleIdentityKey } from "../../config/arrival-identity.ts";
import type { VehiclePosition } from "./types";
import {
  matchesNetworkMapRoute,
  NETWORK_VEHICLE_STALE_SECONDS,
} from "../../config/network-map";

export type CompactNetworkVehicle = {
  route: string;
  lineRef: string;
  directionId: 0 | 1 | null;
  direction: string | null;
  lat: number;
  lon: number;
  bearing: number | null;
  occupancy: string | null;
  id: string | null;
  tripId?: string | null;
  nextStopId: string | null;
};

export type CompactFilterDebug = {
  rawCount: number;
  acceptedCount: number;
  rejectedCount: number;
  firstRejects: string[];
};

function routeShortFromVehicle(v: VehiclePosition): string | null {
  const published = v.routeShortName?.trim();
  if (published) return published;
  const ref = v.lineRef?.trim();
  if (!ref) return null;
  if (ref.includes("_")) return ref.slice(ref.lastIndexOf("_") + 1);
  if (ref.includes(" ")) return ref.slice(ref.lastIndexOf(" ") + 1);
  return ref;
}

export function rejectCompactVehicleReason(v: VehiclePosition): string {
  if (v.lat == null || v.lon == null || !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) {
    return "missing_coordinates";
  }
  const route = routeShortFromVehicle(v);
  if (!route) return "missing_route";
  if (!matchesNetworkMapRoute(route)) return `not_network_route:${route}`;
  const age = v.observationAgeSeconds;
  if (age != null && age > NETWORK_VEHICLE_STALE_SECONDS) {
    return `stale:${age}s`;
  }
  if (v.trackingState === "cancelled" || v.trackingState === "no_scheduled_service") {
    return `tracking:${v.trackingState}`;
  }
  return "unknown";
}

export function toCompactVehicle(v: VehiclePosition): CompactNetworkVehicle | null {
  const route = routeShortFromVehicle(v);
  if (!route) return null;
  if (v.lat == null || v.lon == null || !Number.isFinite(v.lat) || !Number.isFinite(v.lon)) {
    return null;
  }
  if (!matchesNetworkMapRoute(route)) return null;
  const age = v.observationAgeSeconds;
  if (age != null && age > NETWORK_VEHICLE_STALE_SECONDS) return null;
  if (v.trackingState === "cancelled" || v.trackingState === "no_scheduled_service") {
    return null;
  }

  return {
    route,
    lineRef: v.lineRef,
    directionId: v.directionId,
    direction: v.destinationName?.trim() || null,
    lat: v.lat,
    lon: v.lon,
    bearing: v.bearing ?? null,
    occupancy: v.occupancy?.summary ?? null,
    id: v.vehicleRef,
    tripId: v.tripId ?? null,
    nextStopId: v.nextStopId ?? null,
  };
}

export function compactVehiclesWithDebug(
  positions: VehiclePosition[],
): { vehicles: CompactNetworkVehicle[]; debug: CompactFilterDebug } {
  const vehicles: CompactNetworkVehicle[] = [];
  const firstRejects: string[] = [];
  for (const v of positions) {
    const compact = toCompactVehicle(v);
    if (compact) {
      vehicles.push(compact);
      continue;
    }
    if (firstRejects.length < 5) {
      const route = routeShortFromVehicle(v) ?? "?";
      firstRejects.push(`${rejectCompactVehicleReason(v)}:${route}`);
    }
  }
  return {
    vehicles,
    debug: {
      rawCount: positions.length,
      acceptedCount: vehicles.length,
      rejectedCount: positions.length - vehicles.length,
      firstRejects,
    },
  };
}

export function mergeCompactVehicles(
  batches: CompactNetworkVehicle[][],
): CompactNetworkVehicle[] {
  const seen = new Set<string>();
  const out: CompactNetworkVehicle[] = [];
  for (const batch of batches) {
    for (const v of batch) {
      const key = vehicleIdentityKey({
        tripId: v.tripId,
        vehicleRef: v.id,
        routeShortName: v.route,
        lat: v.lat,
        lon: v.lon,
      });
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(v);
    }
  }
  return out;
}

export function countVehiclesByRoute(
  vehicles: CompactNetworkVehicle[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of vehicles) {
    counts[v.route] = (counts[v.route] ?? 0) + 1;
  }
  return counts;
}