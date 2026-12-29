import { haversineMeters } from "@config/geo";
import { matchLandmarks } from "@config/landmarks";
import {
  plannerSuggestionSortScore,
  type PlannerSuggestionContext,
} from "@config/planner-suggestions";
import { stopSuggestionTextRank } from "@config/stop-autocomplete";
import { suggestionDetail, suggestionDisplayLabel } from "./plan-labels";
import type { GeocodeResult, StopSuggestion } from "./types";

export type TripAddressSuggestion = GeocodeResult & { kind: "address" };

export type TripStopSuggestion = StopSuggestion & {
  kind: "stop";
  routes?: string[];
};

export type TripPlannerSuggestion = TripAddressSuggestion | TripStopSuggestion;

export type { PlannerSuggestionContext };

const MAX_SUGGESTIONS = 6;
const DUPLICATE_DISTANCE_METERS = 25;
/** Two entries with one name this close are the same place mapped twice. */
const SAME_PLACE_METERS = 250;
const NUMBERED_STREET =
  /^\d+\s+(?:av|ave|avenue|st|street|rd|road|blvd|boulevard|pl|place|dr|drive|ln|lane|ct|court|way|pkwy|parkway)\.?$/i;

function addressLikeQuery(query: string): boolean {
  const q = query.trim();
  return !q.includes("/") &&
    !NUMBERED_STREET.test(q) &&
    /^\d+[a-z]?(?:-\d+)?\s+\S/i.test(q);
}

/** A shop, office, school… found by name, as opposed to a street address or a stop. */
function isNamedPlace(item: TripPlannerSuggestion): boolean {
  return item.kind === "address" && item.source === "places";
}

/** Between equal matches: stops, then named places, then street addresses. */
function kindOrder(item: TripPlannerSuggestion): number {
  return item.kind === "stop" ? 0 : isNamedPlace(item) ? 1 : 2;
}

function isDuplicate(
  item: TripPlannerSuggestion,
  label: string,
  other: TripPlannerSuggestion,
): boolean {
  const meters = haversineMeters(item.lat, item.lon, other.lat, other.lon);
  if (suggestionDisplayLabel(other).toLowerCase() === label) {
    // Shops share a name; the address under it tells them apart.
    const bothAddressed = suggestionDetail(item) !== null && suggestionDetail(other) !== null;
    return !bothAddressed || meters <= SAME_PLACE_METERS;
  }
  // A shop next to a stop, or two shops in one building, are different answers.
  return !isNamedPlace(item) && meters <= DUPLICATE_DISTANCE_METERS;
}

export function mergeTripSuggestions(
  query: string,
  stops: StopSuggestion[],
  addresses: GeocodeResult[],
  limit = MAX_SUGGESTIONS,
  context?: PlannerSuggestionContext,
): TripPlannerSuggestion[] {
  const max = Math.min(limit, MAX_SUGGESTIONS);
  if (max <= 0) return [];
  const addressFirst = addressLikeQuery(query);
  const stopItems: TripStopSuggestion[] = stops.map((s) => ({
    ...s,
    kind: "stop",
  }));
  const addressItems: TripAddressSuggestion[] = addresses.map((a) => ({
    ...a,
    kind: "address",
  }));

  const landmarks: TripAddressSuggestion[] = matchLandmarks(query).map((place) => ({
    kind: "address",
    label: place.name,
    lat: place.lat,
    lon: place.lon,
  }));
  const landmarkItems = new Set<TripPlannerSuggestion>(landmarks);

  const ordered = addressFirst
    ? [...landmarks, ...addressItems, ...stopItems]
    : [...landmarks, ...stopItems, ...addressItems];

  const stopIds = new Set<string>();
  const pool: TripPlannerSuggestion[] = [];
  for (const item of ordered) {
    const label = suggestionDisplayLabel(item).toLowerCase();
    if (!label) continue;
    if (item.kind === "stop" && stopIds.has(item.stopId)) continue;
    if (pool.some((other) => isDuplicate(item, label, other))) continue;
    if (item.kind === "stop") stopIds.add(item.stopId);
    pool.push(item);
  }

  const foundAt = new Map(pool.map((item, index) => [item, index]));
  pool.sort((a, b) => {
    // The place itself comes before addresses and stops that share its name.
    if (landmarkItems.has(a) !== landmarkItems.has(b)) return landmarkItems.has(a) ? -1 : 1;
    if (addressFirst && a.kind !== b.kind) {
      return a.kind === "address" ? -1 : 1;
    }
    const scoreA = plannerSuggestionSortScore(
      a.kind === "stop"
        ? { ...a, kind: "stop", name: a.name }
        : { ...a, kind: "address", label: a.label },
      query,
      stopSuggestionTextRank,
      context,
    );
    const scoreB = plannerSuggestionSortScore(
      b.kind === "stop"
        ? { ...b, kind: "stop", name: b.name }
        : { ...b, kind: "address", label: b.label },
      query,
      stopSuggestionTextRank,
      context,
    );
    if (scoreA !== scoreB) return scoreA - scoreB;
    // Place search already answers best match first.
    if (isNamedPlace(a) && isNamedPlace(b)) return foundAt.get(a)! - foundAt.get(b)!;
    if (kindOrder(a) !== kindOrder(b)) return kindOrder(a) - kindOrder(b);
    return suggestionDisplayLabel(a).localeCompare(suggestionDisplayLabel(b));
  });

  return pool.slice(0, max);
}

export function suggestionPrimaryLabel(item: TripPlannerSuggestion): string {
  return item.kind === "stop" ? item.name : item.label;
}