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

function dedupeKey(item: TripPlannerSuggestion): string {
  if (item.kind === "stop") return `stop:${item.stopId}`;
  const lat = item.lat.toFixed(4);
  const lon = item.lon.toFixed(4);
  return `addr:${item.label.toLowerCase()}:${lat}:${lon}`;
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
  const out: TripPlannerSuggestion[] = [];
  for (const item of ordered) {
    const key = dedupeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

export function suggestionPrimaryLabel(item: TripPlannerSuggestion): string {
  return item.kind === "stop" ? item.name : item.label;
}