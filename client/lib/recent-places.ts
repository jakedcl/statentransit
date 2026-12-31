import { haversineMeters } from "@config/geo";

export const RECENT_PLACES_KEY = "st.recentPlaces";
export const RECENT_PLACES_MAX = 8;
const DEDUPE_METERS = 25;

export type RecentPlace = {
  label: string;
  lat: number;
  lon: number;
};

function finitePlace(row: unknown): RecentPlace | null {
  if (!row || typeof row !== "object") return null;
  const { label, lat, lon } = row as Record<string, unknown>;
  if (typeof label !== "string" || !label.trim()) return null;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { label: label.trim().slice(0, 80), lat, lon };
}

/** Parse stored recents. Bad rows are dropped. */
export function parseRecentPlaces(raw: string | null): RecentPlace[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: RecentPlace[] = [];
  for (const row of data) {
    const place = finitePlace(row);
    if (!place) continue;
    if (out.some((other) => haversineMeters(place.lat, place.lon, other.lat, other.lon) <= DEDUPE_METERS)) {
      continue;
    }
    out.push(place);
    if (out.length >= RECENT_PLACES_MAX) break;
  }
  return out;
}

export function readRecentPlaces(): RecentPlace[] {
  try {
    return parseRecentPlaces(localStorage.getItem(RECENT_PLACES_KEY));
  } catch {
    return [];
  }
}

function writeRecentPlaces(list: RecentPlace[]) {
  try {
    localStorage.setItem(RECENT_PLACES_KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked */
  }
}

/** Newest first. A place within 25 m of an older one replaces it. */
export function rememberRecentPlace(place: RecentPlace): RecentPlace[] {
  const next = finitePlace(place);
  if (!next) return readRecentPlaces();
  const kept = readRecentPlaces().filter(
    (other) => haversineMeters(next.lat, next.lon, other.lat, other.lon) > DEDUPE_METERS,
  );
  const list = [next, ...kept].slice(0, RECENT_PLACES_MAX);
  writeRecentPlaces(list);
  return list;
}

export function clearRecentPlaces(): void {
  try {
    localStorage.removeItem(RECENT_PLACES_KEY);
  } catch {
    /* storage blocked */
  }
}
