import type { StopFavorite } from "@config/favorites";
import type { NearbyStopResult } from "./types";

const LOCATION_KEY = "statentransit.userLocation";
const WALK_KEY = "statentransit.nearMeWalk";

/** `hub`: the one-tap Downtown hub preset (config/downtown-hub.data.ts). */
export type UserLocationSource = "gps" | "custom" | "hub";

export type StoredUserLocation = {
  lat: number;
  lon: number;
  at: string;
  source?: UserLocationSource;
  /** Geocoded label when the rider set a custom point. */
  label?: string;
  /** Live GPS was outside the SIM corridor; Nearby is an explore fallback. */
  outsideServiceArea?: boolean;
};

export type SaveLocationOptions = {
  outsideServiceArea?: boolean;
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

export function saveGpsUserLocation(lat: number, lon: number) {
  safeWrite(LOCATION_KEY, {
    lat,
    lon,
    at: new Date().toISOString(),
    source: "gps",
    outsideServiceArea: false,
  } satisfies StoredUserLocation);
}

/** @deprecated Use {@link saveGpsUserLocation} or {@link saveCustomUserLocation}. */
export function saveUserLocation(lat: number, lon: number) {
  saveGpsUserLocation(lat, lon);
}

export function saveCustomUserLocation(
  lat: number,
  lon: number,
  label?: string,
  options?: SaveLocationOptions,
) {
  safeWrite(LOCATION_KEY, {
    lat,
    lon,
    at: new Date().toISOString(),
    source: "custom",
    label: label?.trim() || undefined,
    outsideServiceArea: options?.outsideServiceArea ?? false,
  } satisfies StoredUserLocation);
}

export function saveHubUserLocation(
  lat: number,
  lon: number,
  options?: SaveLocationOptions,
) {
  safeWrite(LOCATION_KEY, {
    lat,
    lon,
    at: new Date().toISOString(),
    source: "hub",
    outsideServiceArea: options?.outsideServiceArea ?? false,
  } satisfies StoredUserLocation);
}

export function storedOutsideServiceArea(
  row: StoredUserLocation | null | undefined,
): boolean {
  return row?.outsideServiceArea === true;
}

/**
 * Trip planner may copy stored coords into From only for a labeled custom pin
 * (never hub/explore fallbacks). GPS and legacy rows geocode via locateStart.
 */
export function storedLocationPrefillsTripStart(
  row: StoredUserLocation | null | undefined,
): boolean {
  if (!row) return false;
  if (storedOutsideServiceArea(row) || isHubUserLocation(row)) return false;
  return row.source === "custom" && Boolean(row.label?.trim());
}

/** How long ago the spot was saved; Infinity when the row has no usable time. */
export function storedLocationAgeMs(row: StoredUserLocation, now = Date.now()): number {
  const at = Date.parse(row.at);
  return Number.isFinite(at) ? now - at : Number.POSITIVE_INFINITY;
}

/** A trip must not start from where you were this long ago. */
const TRIP_START_MAX_AGE_MS = 5 * 60_000;
/** A picked spot this old may be left over from an earlier trip. */
export const PICKED_SPOT_OLD_MS = 3 * 60 * 60_000;

/** True when a picked spot is hours old, so it is worth asking whether you still want it. */
export function pickedSpotIsOld(
  row: StoredUserLocation | null | undefined,
  now = Date.now(),
): boolean {
  return (
    row != null &&
    isCustomUserLocation(row) &&
    !storedOutsideServiceArea(row) &&
    storedLocationAgeMs(row, now) >= PICKED_SPOT_OLD_MS
  );
}

/** Keep the picked spot: restarts its clock. */
export function touchStoredUserLocation() {
  const row = readUserLocation();
  if (row) safeWrite(LOCATION_KEY, { ...row, at: new Date().toISOString() });
}

/** Stored coords locateStart may use; hub, out-of-area and old GPS coords are ignored. */
export function storedLocationForTripPlannerLocate(
  row: StoredUserLocation | null | undefined,
  now = Date.now(),
): StoredUserLocation | null {
  if (!row) return null;
  if (!isCustomUserLocation(row) && storedLocationAgeMs(row, now) > TRIP_START_MAX_AGE_MS) return null;
  if (storedOutsideServiceArea(row) || isHubUserLocation(row)) return null;
  return row;
}

/** Set by hand (a custom pin or the Downtown hub), so GPS fixes must not replace it. */
export function isCustomUserLocation(
  row: StoredUserLocation | null | undefined,
): boolean {
  return row?.source === "custom" || row?.source === "hub";
}

export function isHubUserLocation(row: StoredUserLocation | null | undefined): boolean {
  return row?.source === "hub";
}

export function clearStoredUserLocation() {
  try {
    localStorage.removeItem(LOCATION_KEY);
  } catch {
    /* ignore */
  }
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

export function walkMinutesForStop(stopId: string): number | null {
  return readWalkByStop()[stopId]?.walkMinutes ?? null;
}

export function walkDistanceMetersForStop(stopId: string): number | null {
  return readWalkByStop()[stopId]?.distanceMeters ?? null;
}

export function sortFavoritesByWalkDistance(
  stops: StopFavorite[],
  walkByStop: WalkByStop,
): StopFavorite[] {
  if (!Object.keys(walkByStop).length) return stops;
  return [...stops].sort((a, b) => {
    const da = walkByStop[a.stopId]?.distanceMeters ?? Number.POSITIVE_INFINITY;
    const db = walkByStop[b.stopId]?.distanceMeters ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.label.localeCompare(b.label);
  });
}

export function sortFavoritesByWalk(stops: StopFavorite[]): StopFavorite[] {
  return sortFavoritesByWalkDistance(stops, readWalkByStop());
}