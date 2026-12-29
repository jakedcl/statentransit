import { haversineMeters } from "@config/geo";
import { matchLandmarks } from "@config/landmarks";
import {
  plannerSuggestionSortScore,
  type PlannerSuggestionContext,
} from "@config/planner-suggestions";
import { stopSuggestionTextRank } from "@config/stop-autocomplete";
import { suggestionDisplayLabel } from "./plan-labels";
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
const NUMBERED_STREET =
  /^\d+\s+(?:av|ave|avenue|st|street|rd|road|blvd|boulevard|pl|place|dr|drive|ln|lane|ct|court|way|pkwy|parkway)\.?$/i;

function addressLikeQuery(query: string): boolean {
  const q = query.trim();
  return !q.includes("/") &&
    !NUMBERED_STREET.test(q) &&
    /^\d+[a-z]?(?:-\d+)?\s+\S/i.test(q);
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

  const labels = new Set<string>();
  const stopIds = new Set<string>();
  const pool: TripPlannerSuggestion[] = [];
  for (const item of ordered) {
    const label = suggestionDisplayLabel(item).toLowerCase();
    if (!label || labels.has(label)) continue;
    if (item.kind === "stop" && stopIds.has(item.stopId)) continue;
    if (pool.some((other) =>
      haversineMeters(item.lat, item.lon, other.lat, other.lon) <= DUPLICATE_DISTANCE_METERS,
    )) continue;
    labels.add(label);
    if (item.kind === "stop") stopIds.add(item.stopId);
    pool.push(item);
  }

  pool.sort((a, b) => {
    // The place itself comes before addresses and stops that share its name.
    if (landmarkItems.has(a) !== landmarkItems.has(b)) return landmarkItems.has(a) ? -1 : 1;
    if (addressFirst && a.kind !== b.kind) {
      return a.kind === "address" ? -1 : 1;
    }
    const scoreA = plannerSuggestionSortScore(
      a.kind === "stop"
        ? { ...a, kind: "stop", name: a.name }
        : { ...a, kind: "address", label: a.label, layer: a.layer },
      query,
      stopSuggestionTextRank,
      context,
    );
    const scoreB = plannerSuggestionSortScore(
      b.kind === "stop"
        ? { ...b, kind: "stop", name: b.name }
        : { ...b, kind: "address", label: b.label, layer: b.layer },
      query,
      stopSuggestionTextRank,
      context,
    );
    if (scoreA !== scoreB) return scoreA - scoreB;
    return suggestionDisplayLabel(a).localeCompare(suggestionDisplayLabel(b));
  });

  return pool.slice(0, max);
}

export function suggestionPrimaryLabel(item: TripPlannerSuggestion): string {
  return item.kind === "stop" ? item.name : item.label;
}