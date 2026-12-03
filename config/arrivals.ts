import { isOnStatenIsland } from "./borough";
import type { CommuteDirection } from "./favorites";

export const ARRIVALS_NEAR_MILES = 0.5;
export const STOP_MONITORING_BATCH_SIZE = 12;

/** Inferred commute leg from GPS (no manual toggle on arrivals home). */
export function commuteFromPosition(lat: number, lon: number): CommuteDirection {
  return isOnStatenIsland(lat, lon) ? "to_city" : "from_city";
}

export function commuteDirectionLabel(commute: CommuteDirection): string {
  return commute === "to_city" ? "To Manhattan" : "To Staten Island";
}