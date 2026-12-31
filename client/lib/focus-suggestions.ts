import { isOnStatenIsland } from "@config/borough";
import { haversineMeters } from "@config/geo";
import { LANDMARKS } from "@config/landmarks";
import type { RecentPlace } from "./recent-places";
import type { TripPlannerSuggestion } from "./trip-suggestions";

const FOCUS_LIMIT = 8;
const RECENT_LIMIT = 4;
const SAVED_LIMIT = 3;
const SAME_PLACE_METERS = 25;

export type FocusStop = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
};

function address(label: string, lat: number, lon: number): TripPlannerSuggestion {
  return { kind: "address", label, lat, lon };
}

function near(
  item: { lat: number; lon: number },
  other: { lat: number; lon: number } | null,
): boolean {
  if (!other) return false;
  return haversineMeters(item.lat, item.lon, other.lat, other.lon) <= SAME_PLACE_METERS;
}

function matchesQuery(label: string, query: string): boolean {
  if (!query) return true;
  return label.toLowerCase().includes(query);
}

/**
 * Local rows for an empty or one-character field. No network.
 * Ferry terminals stay out until the planner includes ferries.
 */
export function focusSuggestions(opts: {
  field: "start" | "end";
  query: string;
  other: { lat: number; lon: number } | null;
  recents: RecentPlace[];
  saved: FocusStop[];
}): TripPlannerSuggestion[] {
  const query = opts.query.trim().toLowerCase();
  const rows: TripPlannerSuggestion[] = [];
  const push = (item: TripPlannerSuggestion, label: string) => {
    if (rows.length >= FOCUS_LIMIT) return;
    if (!matchesQuery(label, query)) return;
    if (near(item, opts.other)) return;
    if (rows.some((other) => near(item, other))) return;
    rows.push(item);
  };

  for (const place of opts.recents.slice(0, RECENT_LIMIT)) {
    push(address(place.label, place.lat, place.lon), place.label);
  }
  let savedAdded = 0;
  for (const stop of opts.saved) {
    if (savedAdded >= SAVED_LIMIT) break;
    const before = rows.length;
    push(
      { kind: "stop", stopId: stop.stopId, name: stop.name, lat: stop.lat, lon: stop.lon },
      stop.name,
    );
    if (rows.length > before) savedAdded += 1;
  }
  for (const place of LANDMARKS) {
    push(address(place.name, place.lat, place.lon), place.name);
  }

  if (opts.field === "end" && opts.other) {
    const originOnIsland = isOnStatenIsland(opts.other.lat, opts.other.lon);
    rows.sort((a, b) => {
      const aAcross = isOnStatenIsland(a.lat, a.lon) !== originOnIsland;
      const bAcross = isOnStatenIsland(b.lat, b.lon) !== originOnIsland;
      if (aAcross === bAcross) return 0;
      return aAcross ? -1 : 1;
    });
  }
  return rows;
}

export function walkHintText(minutes: number): string {
  return `You could walk it in about ${minutes} min.`;
}
