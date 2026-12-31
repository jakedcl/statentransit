import {
  NYCFERRY_AGENCY_ID,
  SIFERRY_AGENCY_ID,
  SIFERRY_TERMINALS,
  ferryAgencyEnabled,
  ferryLandingByStopId,
} from "@config/multimodal-hubs";
import { noteNycFerryRealtime } from "./feed-status";

export type FerryDepartureStatus = "live" | "scheduled";

export type FerryDeparture = {
  tripId: string;
  stopId: string;
  destinationStopId: string;
  departureTime: string;
  arrivalTime: string;
  serviceId: string;
  serviceDate: string;
  routeId?: string | null;
  headsign?: string | null;
  directionId?: number | null;
  status?: FerryDepartureStatus;
  scheduledDepartureTime?: string;
  vehicleId?: string | null;
  vehicleLat?: number | null;
  vehicleLon?: number | null;
};

export type FerryDeparturesPayload = {
  agencyId: string;
  mode: string;
  routeId: string | null;
  stopId: string;
  stopName: string;
  destinationStopId: string | null;
  destinationName: string | null;
  timezone: string;
  asOf: string;
  scheduleBuiltAt: string;
  realtime?: "ok" | "unavailable" | "skipped";
  departures: FerryDeparture[];
};

export type FerryVehicle = {
  vehicleId: string | null;
  tripId: string | null;
  routeId: string | null;
  label: string | null;
  lat: number;
  lon: number;
  bearing: number | null;
};

export type FerryVehiclesPayload = {
  agencyId: string;
  fetchedAt: string;
  vehicles: FerryVehicle[];
};

/** Enough boats that the nearby row and landing card can share one cached response. */
export const FERRY_FETCH_LIMIT = 12;
const SIFERRY_CACHE_MS = 10 * 60_000;
const NYCFERRY_CACHE_MS = 25_000;
const FETCH_TIMEOUT_MS = 12_000;

type CacheEntry = { at: number; payload: FerryDeparturesPayload };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<FerryDeparturesPayload>>();

let vehiclesCache: { at: number; payload: FerryVehiclesPayload } | null = null;
let vehiclesInflight: Promise<FerryVehiclesPayload> | null = null;

export function resetFerryScheduleCache(): void {
  cache.clear();
  inflight.clear();
  vehiclesCache = null;
  vehiclesInflight = null;
}

export function upcomingFerryDepartures(
  departures: readonly FerryDeparture[],
  now: Date,
  limit: number,
): FerryDeparture[] {
  const nowMs = now.getTime();
  return departures
    .filter((row) => Date.parse(row.departureTime) >= nowMs)
    .slice(0, limit);
}

export function ferryMinutesAway(iso: string, now: Date): number {
  return Math.max(0, Math.round((Date.parse(iso) - now.getTime()) / 60_000));
}

export function ferryDepartureStatus(row: FerryDeparture): FerryDepartureStatus {
  return row.status === "live" ? "live" : "scheduled";
}

function cacheMsForAgency(agencyId: string): number {
  return agencyId === NYCFERRY_AGENCY_ID ? NYCFERRY_CACHE_MS : SIFERRY_CACHE_MS;
}

async function requestDepartures(
  agencyId: string,
  stopId: string,
  limit: number,
  at?: Date,
): Promise<FerryDeparturesPayload> {
  const params = new URLSearchParams({ stopId, limit: String(limit), agency: agencyId });
  if (at) params.set("at", at.toISOString());
  const response = await fetch(`/api/schedule/departures?${params}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Ferry schedule ${response.status}`);
  }
  return (await response.json()) as FerryDeparturesPayload;
}

/** Longer than a crossing, so boats already on the water are included. */
const SAILINGS_LOOKBACK_MS = 30 * 60_000;

/** SI Ferry boats on the water now plus the next couple of hours, from both terminals. */
export async function fetchSiferrySailings(now: Date): Promise<FerryDeparture[]> {
  const at = new Date(now.getTime() - SAILINGS_LOOKBACK_MS);
  const payloads = await Promise.all(
    SIFERRY_TERMINALS.map((t) =>
      requestDepartures(SIFERRY_AGENCY_ID, t.stopId, FERRY_FETCH_LIMIT, at),
    ),
  );
  return payloads.flatMap((payload) => payload.departures);
}

/**
 * Next boats from one landing. Cached in memory so bus polls never trigger
 * another ferry request. Failures stay local: callers catch them.
 */
export async function fetchFerryDepartures(
  stopId: string,
  limit: number = FERRY_FETCH_LIMIT,
): Promise<FerryDeparturesPayload> {
  const landing = ferryLandingByStopId(stopId);
  if (!landing) {
    throw new Error(`Unknown ferry landing ${stopId}`);
  }
  if (!ferryAgencyEnabled(landing.agencyId)) {
    throw new Error(`${landing.agencyId} is not enabled`);
  }
  const key = `${landing.agencyId}|${stopId}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < cacheMsForAgency(landing.agencyId)) {
    return hit.payload;
  }
  const pending = inflight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const payload = await requestDepartures(landing.agencyId, stopId, limit);
    if (landing.agencyId === NYCFERRY_AGENCY_ID) noteNycFerryRealtime(payload.realtime);
    cache.set(key, { at: Date.now(), payload });
    return payload;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, request);
  return request;
}

/** Live NYC Ferry boats. SI Ferry has no vehicle feed. */
export async function fetchNycferryVehicles(): Promise<FerryVehiclesPayload> {
  if (!ferryAgencyEnabled(NYCFERRY_AGENCY_ID)) {
    throw new Error("NYC Ferry is not enabled");
  }
  if (vehiclesCache && Date.now() - vehiclesCache.at < NYCFERRY_CACHE_MS) {
    return vehiclesCache.payload;
  }
  if (vehiclesInflight) return vehiclesInflight;

  vehiclesInflight = (async () => {
    const params = new URLSearchParams({ agency: NYCFERRY_AGENCY_ID });
    const response = await fetch(`/api/ferry/vehicles?${params}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Ferry vehicles ${response.status}`);
    }
    const payload = (await response.json()) as FerryVehiclesPayload;
    vehiclesCache = { at: Date.now(), payload };
    return payload;
  })().finally(() => {
    vehiclesInflight = null;
  });

  return vehiclesInflight;
}

export { NYCFERRY_AGENCY_ID, SIFERRY_AGENCY_ID };
