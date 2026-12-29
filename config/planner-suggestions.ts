import { isOnStatenIsland } from "./borough.ts";
import { plainPlaceText } from "./place-text.ts";
import { isInManhattan } from "./place-label.ts";

/** Pelias focus when Staten Island riders search destinations (Manhattan core). */
export const MANHATTAN_GEOCODE_FOCUS = { lat: 40.7527, lon: -73.9772 } as const;

/** Default geosearch focus near the NYC–Staten Island corridor. */
export const STATEN_ISLAND_GEOCODE_FOCUS = { lat: 40.64, lon: -74.08 } as const;

/** Middle of the island, for trips home from Manhattan. */
export const STATEN_ISLAND_CENTER_FOCUS = { lat: 40.58, lon: -74.15 } as const;

export type GeocodeFocus = { lat: number; lon: number };

export type PlannerSuggestionContext = {
  origin?: { lat: number; lon: number } | null;
  field?: "start" | "end";
};

export function geocodeFocusForPlanner(ctx: PlannerSuggestionContext): GeocodeFocus {
  const { origin, field } = ctx;
  if (field === "end" && origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lon)) {
    if (isOnStatenIsland(origin.lat, origin.lon)) return MANHATTAN_GEOCODE_FOCUS;
    if (isInManhattan(origin.lat, origin.lon)) return STATEN_ISLAND_CENTER_FOCUS;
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
  /** "places": a shop, office, school… found by name. */
  source?: string;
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
  } else if (item.source === "places") {
    // On the same scale as stops: the exact name wins, "Wall Street Plaza" stays below Wall St.
    const name = plainPlaceText((item.label ?? "").replace(/,[^,]*$/, ""));
    const typed = plainPlaceText(q);
    score = name === typed ? 1 : name.startsWith(typed) ? 2 : 4;
  } else {
    const label = plainPlaceText(item.label ?? "");
    const typed = plainPlaceText(q);
    score = label.startsWith(typed) ? 4 : label.includes(typed) ? 5 : 6;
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
  } else if (ctx?.field === "end" && origin && isInManhattan(origin.lat, origin.lon)) {
    // SIM buses only cross: from Manhattan, the Staten Island one is the one they can ride to.
    if (isOnStatenIsland(item.lat, item.lon)) score -= 20;
  }

  return score;
}