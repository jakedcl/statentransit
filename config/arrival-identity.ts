/** 30s bucket for matching live expected times across stops (map merge, weak keys). */
export const ARRIVAL_TIME_BUCKET_MS = 30_000;

export type ArrivalIdentityLike = {
  routeShortName: string;
  directionId?: 0 | 1 | null;
  tripId?: string | null;
  vehicleRef?: string | null;
  destinationName?: string;
  expectedArrivalTime?: string | null;
  aimedArrivalTime?: string | null;
  minutesAway?: number | null;
  trackingState?: string;
};

export type VehicleIdentityLike = {
  id?: string | null;
  route?: string;
  tripId?: string | null;
  vehicleRef?: string | null;
  routeShortName?: string;
  lat?: number | null;
  lon?: number | null;
};

/** SIRI DatedVehicleJourneyRef vs GTFS trip_id: strip agency prefix for comparison. */
export function normalizeTripId(tripId: string | null | undefined): string | null {
  const raw = tripId?.trim();
  if (!raw || raw === "null") return null;
  let t = raw;
  if (t.startsWith("MTA NYCT_")) t = t.slice("MTA NYCT_".length);
  else if (t.startsWith("MTA_NYCT_")) t = t.slice("MTA_NYCT_".length);
  return t || null;
}

function arrivalTimeBucket(arrival: ArrivalIdentityLike): string | number {
  const iso = arrival.expectedArrivalTime ?? arrival.aimedArrivalTime;
  if (iso) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) {
      return Math.round(ms / ARRIVAL_TIME_BUCKET_MS);
    }
  }
  if (arrival.minutesAway != null && Number.isFinite(arrival.minutesAway)) {
    return `m${arrival.minutesAway}`;
  }
  return "na";
}

/**
 * Canonical identity for a stop arrival row: normalized trip id, else vehicle (+ route + time),
 * else route + direction + time (+ destination).
 */
export function arrivalIdentityKey(arrival: ArrivalIdentityLike): string {
  const trip = normalizeTripId(arrival.tripId);
  if (trip) return `trip:${trip}`;
  const vehicle = arrival.vehicleRef?.trim();
  if (vehicle) {
    return `vehicle:${vehicle}:${arrival.routeShortName}:${arrivalTimeBucket(arrival)}`;
  }
  const dir = arrival.directionId ?? "x";
  const dest = (arrival.destinationName ?? "").trim().toLowerCase();
  return `weak:${arrival.routeShortName}:${dir}:${arrivalTimeBucket(arrival)}:${dest}`;
}

/** Keep SIRI links stable across position updates, including compact map rows. */
export function vehicleKey(v: VehicleIdentityLike): string {
  const ref = v.vehicleRef?.trim() || v.id?.trim();
  if (ref) return ref;
  const trip = normalizeTripId(v.tripId);
  if (trip) return `trip:${trip}`;
  const { lat, lon } = v;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  return `${v.routeShortName ?? v.route ?? "?"}:${lat}:${lon}`;
}

export function matchesVehicle(v: VehicleIdentityLike, selected?: string | null): boolean {
  return Boolean(selected?.trim()) && vehicleKey(v) === selected?.trim();
}

/** Group reports of a journey even if its assigned vehicle changed. */
export function vehicleIdentityKey(vehicle: VehicleIdentityLike): string {
  const trip = normalizeTripId(vehicle.tripId);
  return trip ? `trip:${trip}` : vehicleKey(vehicle);
}

export function distinctVehicles<T extends VehicleIdentityLike>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = vehicleIdentityKey(row);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sameArrivalIdentity(
  a: ArrivalIdentityLike,
  b: ArrivalIdentityLike,
): boolean {
  return arrivalIdentityKey(a) === arrivalIdentityKey(b);
}

const LIVE_TRACKING = new Set(["live", "stale", "not_monitored"]);

/** Prefer live SIRI rows over timetable `scheduled` when keys collide at one stop. */
export function preferLiveOverScheduled<
  T extends ArrivalIdentityLike & { trackingState?: string },
>(kept: T, other: T): T {
  const score = (s?: string) =>
    s && LIVE_TRACKING.has(s) ? 2 : s === "scheduled" ? 1 : 0;
  return score(other.trackingState) > score(kept.trackingState) ? other : kept;
}

export type DedupeArrivalsOptions<
  T extends ArrivalIdentityLike & { trackingState?: string },
> = {
  onDuplicate?: (kept: T, other: T) => T;
};

/** Drop later rows that share an identity key; default keeps the first. */
export function dedupeArrivals<
  T extends ArrivalIdentityLike & { trackingState?: string },
>(arrivals: T[], options?: DedupeArrivalsOptions<T>): T[] {
  const onDuplicate = options?.onDuplicate;
  const indexByKey = new Map<string, number>();
  const out: T[] = [];
  for (const arrival of arrivals) {
    const key = arrivalIdentityKey(arrival);
    const existing = indexByKey.get(key);
    if (existing === undefined) {
      indexByKey.set(key, out.length);
      out.push(arrival);
      continue;
    }
    if (onDuplicate) {
      out[existing] = onDuplicate(out[existing]!, arrival);
    }
  }
  return out;
}

/** Live/scheduled rows must carry a trip id or vehicle ref before UI display. */
export function assertArrivalsDisplayable(
  arrivals: readonly ArrivalIdentityLike[],
): void {
  for (const a of arrivals) {
    const state = a.trackingState;
    if (state !== "live" && state !== "scheduled" && state !== "stale" && state !== "not_monitored") {
      continue;
    }
    if (normalizeTripId(a.tripId) || a.vehicleRef?.trim()) continue;
    throw new Error(
      `Arrival missing trip/vehicle identity (${a.routeShortName}, trackingState=${state})`,
    );
  }
}