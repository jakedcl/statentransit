import type { GeoStop } from "./trip-planner";

export type StopSuggestion = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
};

export function autocompleteStops(
  stops: Record<string, GeoStop>,
  query: string,
  limit = 8,
): StopSuggestion[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: StopSuggestion[] = [];
  for (const [stopId, stop] of Object.entries(stops)) {
    if (!stop.name.toLowerCase().includes(q)) continue;
    hits.push({ stopId, name: stop.name, lat: stop.lat, lon: stop.lon });
    if (hits.length >= limit) break;
  }
  return hits.sort((a, b) => a.name.localeCompare(b.name));
}