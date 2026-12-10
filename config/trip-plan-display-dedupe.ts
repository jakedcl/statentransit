import { arrivalIdentityKey, normalizeTripId } from "./arrival-identity.ts";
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
    tripId?: string | null;
    vehicleRef?: string | null;
    routeShortName?: string;
    trackingState?: string;
    expectedArrivalTime?: string | null;
    aimedArrivalTime?: string | null;
    minutesAway?: number | null;
  }>;
};

const NEIGHBOR_BOARD_STOPS_ON_PATTERN = 2;
const NEIGHBOR_BOARD_METERS = 120;

/** One physical bus must not appear on two plan cards (trip id, else vehicle ref). */
function liveBusClaimKeys(option: TripPlanOptionLike): string[] {
  const out: string[] = [];
  for (const a of option.nextArrivals) {
    if (a.trackingState !== "live") continue;
    const trip = normalizeTripId(a.tripId);
    if (trip) {
      out.push(`trip:${trip}`);
      continue;
    }
    const vehicle = a.vehicleRef?.trim();
    if (vehicle) {
      out.push(`vehicle:${vehicle}`);
      continue;
    }
    out.push(
      arrivalIdentityKey({
        routeShortName: a.routeShortName ?? option.routeShortName,
        directionId: option.directionId,
        tripId: a.tripId,
        vehicleRef: a.vehicleRef,
        expectedArrivalTime: a.expectedArrivalTime,
        aimedArrivalTime: a.aimedArrivalTime,
        minutesAway: a.minutesAway,
      }),
    );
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
  const av = new Set(liveBusClaimKeys(a));
  if (!av.size) return false;
  for (const id of liveBusClaimKeys(b)) {
    if (av.has(id)) return true;
  }
  return false;
}

function optionSortKey(option: TripPlanOptionLike): number {
  if (option.totalMinutesEstimate != null) return option.totalMinutesEstimate;
  return option.walkToMinutes + (liveBusClaimKeys(option).length ? 0 : 50);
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
  if (liveBusClaimKeys(candidate).length || liveBusClaimKeys(kept).length) {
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
  const claimedIdentities = new Set<string>();

  for (const option of sorted) {
    const claims = liveBusClaimKeys(option);
    if (claims.some((id) => claimedIdentities.has(id))) continue;
    if (kept.some((row) => isDuplicateSuggestion(option, row))) continue;
    for (const id of claims) claimedIdentities.add(id);
    kept.push(option);
  }

  return kept;
}