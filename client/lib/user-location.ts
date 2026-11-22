import type { NearbyStopResult } from "./types";

const LOCATION_KEY = "statentransit.userLocation";
const WALK_KEY = "statentransit.nearMeWalk";

export type StoredUserLocation = {
  lat: number;
  lon: number;
  at: string;
};

export type WalkByStop = Record<
  string,
  { walkMinutes: number; distanceMeters: number }
>;

function safeRead<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWrite(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export function saveUserLocation(lat: number, lon: number) {
  safeWrite(LOCATION_KEY, {
    lat,
    lon,
    at: new Date().toISOString(),
  } satisfies StoredUserLocation);
}

export function readUserLocation(): StoredUserLocation | null {
  const row = safeRead<StoredUserLocation>(LOCATION_KEY);
  if (!row || typeof row.lat !== "number" || typeof row.lon !== "number") {
    return null;
  }
  return row;
}

export function saveNearMeWalkContext(results: NearbyStopResult[]) {
  const map: WalkByStop = {};
  for (const r of results) {
    const prev = map[r.stopId];
    if (!prev || r.distanceMeters < prev.distanceMeters) {
      map[r.stopId] = {
        walkMinutes: r.walkMinutes,
        distanceMeters: r.distanceMeters,
      };
    }
  }
  safeWrite(WALK_KEY, map);
}

export function readWalkByStop(): WalkByStop {
  return safeRead<WalkByStop>(WALK_KEY) ?? {};
}

export function nearestStopIdFromWalk(): string | null {
  const map = readWalkByStop();
  let best: { stopId: string; distance: number } | null = null;
  for (const [stopId, row] of Object.entries(map)) {
    if (!best || row.distanceMeters < best.distance) {
      best = { stopId, distance: row.distanceMeters };
    }
  }
  return best?.stopId ?? null;
}

export function walkMinutesForStop(stopId: string): number | null {
  return readWalkByStop()[stopId]?.walkMinutes ?? null;
}