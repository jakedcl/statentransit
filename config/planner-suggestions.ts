import { isOnStatenIsland } from "./borough.ts";
import { isInManhattan } from "./place-label.ts";

/** Pelias focus when Staten Island riders search destinations (Manhattan core). */
export const MANHATTAN_GEOCODE_FOCUS = { lat: 40.7527, lon: -73.9772 } as const;

/** Default geosearch focus near the NYC–Staten Island corridor. */
export const STATEN_ISLAND_GEOCODE_FOCUS = { lat: 40.64, lon: -74.08 } as const;

export type GeocodeFocus = { lat: number; lon: number };

export type PlannerSuggestionContext = {
  origin?: { lat: number; lon: number } | null;
  field?: "start" | "end";
};

export function geocodeFocusForPlanner(ctx: PlannerSuggestionContext): GeocodeFocus {
  const { origin, field } = ctx;
  if (
    field === "end" &&
    origin &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lon) &&
    isOnStatenIsland(origin.lat, origin.lon)
  ) {
    return MANHATTAN_GEOCODE_FOCUS;
  }
  return STATEN_ISLAND_GEOCODE_FOCUS;
}

const MANHATTAN_LABEL = /\bmanhattan\b/i;
const SI_LABEL = /\bstaten island\b/i;
const VENUE_LAYERS = new Set(["venue", "poi", "station", "stop", "address"]);

export type PlannerSuggestionSortInput = {
  lat: number;
  lon: number;
  label?: string;
  layer?: string;
  kind?: "stop" | "address";
  name?: string;
  stopId?: string;
};

/** Lower score sorts earlier. */
export function plannerSuggestionSortScore(
  item: PlannerSuggestionSortInput,
  query: string,
  stopTextRank: (
    stopId: string,
    name: string,
    q: string,
    tokens: string[],
  ) => number,
  ctx?: PlannerSuggestionContext,
): number {
  const q = query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  let score: number;

  if (item.kind === "stop" && item.name) {
    score = stopTextRank(item.stopId ?? "", item.name.toLowerCase(), q, tokens);
  } else {
    const label = (item.label ?? "").toLowerCase();
    score = label.startsWith(q) ? 4 : label.includes(q) ? 5 : 6;
    if (VENUE_LAYERS.has(item.layer ?? "")) score -= 1;
    if (MANHATTAN_LABEL.test(item.label ?? "")) score -= 2;
    if (SI_LABEL.test(item.label ?? "")) score += 1;
  }

  const origin = ctx?.origin;
  if (
    ctx?.field === "end" &&
    origin &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lon) &&
    isOnStatenIsland(origin.lat, origin.lon)
  ) {
    const destOnSi = isOnStatenIsland(item.lat, item.lon);
    if (!destOnSi) {
      score -= 20;
      if (isInManhattan(item.lat, item.lon)) score -= 5;
    } else {
      score += 4;
    }
  }

  return score;
}