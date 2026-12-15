import type { GeoStop } from "./trip-planner.ts";

export type StopSuggestion = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
};

/** Lower is better: exact stop number, then name/word starts, then any containment. */
export function stopSuggestionTextRank(
  stopId: string,
  name: string,
  q: string,
  tokens: string[],
): number {
  if (stopId === q) return 0;
  if (name.startsWith(q)) return 1;
  const words = name.split(/[^a-z0-9]+/);
  if (tokens.every((tok) => words.some((w) => w.startsWith(tok)))) return 2;
  return 3;
}

export function autocompleteStops(
  stops: Record<string, GeoStop>,
  query: string,
  limit = 8,
): StopSuggestion[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const hits: Array<StopSuggestion & { rank: number }> = [];
  for (const [stopId, stop] of Object.entries(stops)) {
    const name = stop.name.toLowerCase();
    const byId = stopId === q;
    if (!byId && !tokens.every((tok) => name.includes(tok))) continue;
    hits.push({
      stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      rank: stopSuggestionTextRank(stopId, name, q, tokens),
    });
  }
  return hits
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ rank: _rank, ...row }) => row);
}
