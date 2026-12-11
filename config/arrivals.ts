import { isOnStatenIsland } from "./borough.ts";
import type { CommuteDirection } from "./favorites.ts";
import { METERS_PER_MILE } from "./geo.ts";

export const ARRIVALS_NEAR_MILES = 0.75;

/** Miles used for the nearby ring when search has no distance cap (`nearMiles` null). */
export function effectiveArrivalsNearMiles(
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
): number {
  return nearMiles ?? ARRIVALS_NEAR_MILES;
}

/** Map ring and labels: same nominal radius as the nearby search (cap), not unbounded nearest mode. */
export function arrivalsNearRadiusMeters(
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
): number {
  return effectiveArrivalsNearMiles(nearMiles) * METERS_PER_MILE;
}

/** Max straight-line distance for the nearby stop query (`Infinity` when uncapped). */
export function arrivalsNearSearchMaxMeters(
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
): number {
  if (nearMiles === null) return Number.POSITIVE_INFINITY;
  return nearMiles * METERS_PER_MILE;
}

/** Upcoming buses shown per route at a stop (not a per-stop total). */
export const MAX_ARRIVALS_PER_ROUTE = 3;
export const ARRIVALS_NEAREST_LIMIT = 12;
export const STOP_MONITORING_BATCH_SIZE = 12;

/** `null` = no distance cap (nearest SIM stops on commute side). */
export function parseArrivalsNearMilesParam(
  raw: string | undefined,
): number | null {
  if (raw === "nearest" || raw === "all") return null;
  if (raw === undefined || raw === "") return ARRIVALS_NEAR_MILES;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return ARRIVALS_NEAR_MILES;
  return n;
}

/** Inferred commute leg from GPS (no manual toggle on arrivals home). */
export function commuteFromPosition(lat: number, lon: number): CommuteDirection {
  return isOnStatenIsland(lat, lon) ? "to_city" : "from_city";
}

export function commuteDirectionLabel(commute: CommuteDirection): string {
  return commute === "to_city" ? "To Manhattan" : "To Staten Island";
}