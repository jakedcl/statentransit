import { haversineMeters } from "@config/geo";
import { suggestionDisplayLabel } from "./plan-labels";
import type { GeocodeResult, StopSuggestion } from "./types";

export type TripAddressSuggestion = GeocodeResult & { kind: "address" };

export type TripStopSuggestion = StopSuggestion & {
  kind: "stop";
  routes?: string[];
};

export type TripPlannerSuggestion = TripAddressSuggestion | TripStopSuggestion;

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

  const ordered = addressFirst
    ? [...addressItems, ...stopItems]
    : [...stopItems, ...addressItems];

  const labels = new Set<string>();
  const stopIds = new Set<string>();
  const out: TripPlannerSuggestion[] = [];
  for (const item of ordered) {
    const label = suggestionDisplayLabel(item).toLowerCase();
    if (!label || labels.has(label)) continue;
    if (item.kind === "stop" && stopIds.has(item.stopId)) continue;
    if (out.some((other) =>
      haversineMeters(item.lat, item.lon, other.lat, other.lon) <= DUPLICATE_DISTANCE_METERS,
    )) continue;
    labels.add(label);
    if (item.kind === "stop") stopIds.add(item.stopId);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function suggestionPrimaryLabel(item: TripPlannerSuggestion): string {
  return item.kind === "stop" ? item.name : item.label;
}
