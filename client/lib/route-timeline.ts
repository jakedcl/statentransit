import { dedupeArrivals } from "@config/arrival-identity";
import { vehicleProgressScore } from "./mta-label";
import type { RouteLayoutDirection, VehiclePosition } from "./types";

/** "MTA NYCT_1697" -> "1697" (the number printed on the bus). */
export function vehicleNumber(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const tail = ref.includes("_") ? ref.slice(ref.lastIndexOf("_") + 1) : ref;
  const trimmed = tail.trim();
  return trimmed || null;
}

function normalizeName(name: string | null | undefined): string {
  return (name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Index of the stop a bus is heading to, in one direction's stop list (-1 when not on it). */
export function nextStopIndex(
  stops: RouteLayoutDirection["stops"],
  vehicle: Pick<VehiclePosition, "nextStopId" | "currentStopName">,
): number {
  if (vehicle.nextStopId) {
    const byId = stops.findIndex((s) => s.stopId === vehicle.nextStopId);
    if (byId >= 0) return byId;
  }
  const name = normalizeName(vehicle.currentStopName);
  if (!name) return -1;
  return stops.findIndex((s) => normalizeName(s.name) === name);
}

/** The direction (layout directionId) a bus runs in: its own, else the one whose stops it is heading to. */
export function vehicleDirectionId(
  directions: RouteLayoutDirection[],
  vehicle: VehiclePosition,
): number | null {
  if (vehicle.directionId === 0 || vehicle.directionId === 1) {
    if (directions.some((d) => d.directionId === vehicle.directionId)) {
      return vehicle.directionId;
    }
  }
  const match = directions.find((d) => nextStopIndex(d.stops, vehicle) >= 0);
  return match?.directionId ?? null;
}

export type DirectionTimeline = {
  /** Buses keyed by the index of the stop they are approaching, closest first. */
  byStop: Map<number, VehiclePosition[]>;
  /** Buses in this direction that could not be matched to a stop on its list. */
  unplaced: VehiclePosition[];
};

function dedupeVehiclePositions(vehicles: VehiclePosition[]): VehiclePosition[] {
  return dedupeArrivals(
    vehicles.map((v) => ({
      ...v,
      routeShortName: v.routeShortName,
      tripId: v.tripId,
      vehicleRef: v.vehicleRef,
    })),
  );
}

export function placeVehicles(
  direction: RouteLayoutDirection,
  directions: RouteLayoutDirection[],
  vehicles: VehiclePosition[],
): DirectionTimeline {
  const byStop = new Map<number, VehiclePosition[]>();
  const unplaced: VehiclePosition[] = [];
  for (const v of dedupeVehiclePositions(vehicles)) {
    if (vehicleDirectionId(directions, v) !== direction.directionId) continue;
    const idx = nextStopIndex(direction.stops, v);
    if (idx < 0) {
      unplaced.push(v);
      continue;
    }
    const bucket = byStop.get(idx) ?? [];
    bucket.push(v);
    byStop.set(idx, bucket);
  }
  for (const bucket of byStop.values()) {
    bucket.sort((a, b) => vehicleProgressScore(a) - vehicleProgressScore(b));
  }
  return { byStop, unplaced };
}

/**
 * Which direction to open: the selected bus's, else the commute side
 * (to_city = GTFS direction 0, "To Manhattan"), else the first one.
 */
export function defaultDirectionId(
  directions: RouteLayoutDirection[],
  vehicles: VehiclePosition[],
  selectedBusId: string | null,
  commute: "to_city" | "from_city" | null,
): number | null {
  if (!directions.length) return null;
  if (selectedBusId) {
    const bus = vehicles.find((v) => v.vehicleRef === selectedBusId);
    const id = bus ? vehicleDirectionId(directions, bus) : null;
    if (id !== null) return id;
  }
  const preferred = commute === "from_city" ? 1 : 0;
  return (
    directions.find((d) => d.directionId === preferred)?.directionId ??
    directions[0].directionId
  );
}

/** "~11 passengers" when the feed counts them. */
export function passengerLabel(
  occupancy: VehiclePosition["occupancy"],
): string | null {
  const n = occupancy?.passengerCount;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  return `~${Math.round(n)} ${Math.round(n) === 1 ? "passenger" : "passengers"}`;
}

/** "<1 min" / "3 min" from the feed's expected arrival, null when unknown. */
export function busMinutesLabel(minutes: number | null | undefined): string | null {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) return null;
  return minutes < 1 ? "<1 min" : `${Math.round(minutes)} min`;
}
