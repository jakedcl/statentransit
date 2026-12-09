import { haversineMeters } from "./geo.ts";

export type TripPlanOptionLike = {
  routeShortName: string;
  directionId: 0 | 1;
  boardStopId: string;
  boardLat: number;
  boardLon: number;
  patternStopIds?: string[];
  pathStopIds: string[];
  walkToMinutes: number;
  totalMinutesEstimate: number | null;
  nextArrivals: Array<{
    vehicleRef?: string | null;
    trackingState?: string;
  }>;
};

const NEIGHBOR_BOARD_STOPS_ON_PATTERN = 2;
const NEIGHBOR_BOARD_METERS = 120;

function liveVehicleRefs(option: TripPlanOptionLike): string[] {
  const out: string[] = [];
  for (const a of option.nextArrivals) {
    if (a.trackingState !== "live") continue;
    const id = a.vehicleRef?.trim();
    if (id) out.push(id);
  }
  return out;
}

function patternIndex(pattern: string[], stopId: string): number {
  return pattern.indexOf(stopId);
}

function neighboringBoardStops(a: TripPlanOptionLike, b: TripPlanOptionLike): boolean {
  if (a.boardStopId === b.boardStopId) return true;
  const pattern =
    (a.patternStopIds?.length ?? 0) >= 2 ? a.patternStopIds! : a.pathStopIds;
  const otherPattern =
    (b.patternStopIds?.length ?? 0) >= 2 ? b.patternStopIds! : b.pathStopIds;
  if (pattern.join() !== otherPattern.join()) {
    const dist = haversineMeters(a.boardLat, a.boardLon, b.boardLat, b.boardLon);
    return dist <= NEIGHBOR_BOARD_METERS;
  }
  const ia = patternIndex(pattern, a.boardStopId);
  const ib = patternIndex(pattern, b.boardStopId);
  if (ia < 0 || ib < 0) return false;
  return Math.abs(ia - ib) <= NEIGHBOR_BOARD_STOPS_ON_PATTERN;
}

function sharesLiveVehicle(a: TripPlanOptionLike, b: TripPlanOptionLike): boolean {
  const av = new Set(liveVehicleRefs(a));
  if (!av.size) return false;
  for (const id of liveVehicleRefs(b)) {
    if (av.has(id)) return true;
  }
  return false;
}

function optionSortKey(option: TripPlanOptionLike): number {
  if (option.totalMinutesEstimate != null) return option.totalMinutesEstimate;
  return option.walkToMinutes + (liveVehicleRefs(option).length ? 0 : 50);
}

function isDuplicateSuggestion(
  candidate: TripPlanOptionLike,
  kept: TripPlanOptionLike,
): boolean {
  if (
    candidate.routeShortName !== kept.routeShortName ||
    candidate.directionId !== kept.directionId
  ) {
    return false;
  }
  if (!neighboringBoardStops(candidate, kept)) return false;
  if (sharesLiveVehicle(candidate, kept)) return true;
  if (liveVehicleRefs(candidate).length || liveVehicleRefs(kept).length) {
    return false;
  }
  return true;
}

/**
 * Drop plan cards that are the same route from neighboring board stops, and ensure each
 * live vehicle appears on at most one card.
 */
export function dedupeTripPlanOptions<T extends TripPlanOptionLike>(
  options: T[],
): T[] {
  const sorted = [...options].sort((a, b) => optionSortKey(a) - optionSortKey(b));
  const kept: T[] = [];
  const claimedVehicles = new Set<string>();

  for (const option of sorted) {
    const vehicles = liveVehicleRefs(option);
    if (vehicles.some((id) => claimedVehicles.has(id))) continue;
    if (kept.some((row) => isDuplicateSuggestion(option, row))) continue;
    for (const id of vehicles) claimedVehicles.add(id);
    kept.push(option);
  }

  return kept;
}