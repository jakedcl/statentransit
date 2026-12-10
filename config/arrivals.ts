import { isOnStatenIsland } from "./borough.ts";
import type { CommuteDirection } from "./favorites.ts";

export const ARRIVALS_NEAR_MILES = 0.75;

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