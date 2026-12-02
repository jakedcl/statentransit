import type { GeocodeResult, StopSuggestion } from "./types";

export type TripAddressSuggestion = GeocodeResult & { kind: "address" };

export type TripStopSuggestion = StopSuggestion & {
  kind: "stop";
  routes?: string[];
};

export type TripPlannerSuggestion = TripAddressSuggestion | TripStopSuggestion;

function addressLikeQuery(query: string): boolean {
  const q = query.trim();
  if (!q) return false;
  if (/\d/.test(q)) return true;
  return /\b(ave|avenue|st|street|rd|road|blvd|boulevard|pl|place|dr|drive|ln|lane|ct|court|way)\b/i.test(
    q,
  );
}

function coordKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)}:${lon.toFixed(4)}`;
}

function dedupeKey(item: TripPlannerSuggestion): string {
  if (item.kind === "stop") return `stop:${item.stopId}`;
  return `addr:${item.label.toLowerCase()}`;
}

export function mergeTripSuggestions(
  query: string,
  stops: StopSuggestion[],
  addresses: GeocodeResult[],
  limit = 6,
): TripPlannerSuggestion[] {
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

  const seen = new Set<string>();
  const seenCoords = new Set<string>();
  const out: TripPlannerSuggestion[] = [];
  for (const item of ordered) {
    const key = dedupeKey(item);
    const place = coordKey(item.lat, item.lon);
    if (seen.has(key) || seenCoords.has(place)) continue;
    seen.add(key);
    seenCoords.add(place);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function suggestionPrimaryLabel(item: TripPlannerSuggestion): string {
  return item.kind === "stop" ? item.name : item.label;
}