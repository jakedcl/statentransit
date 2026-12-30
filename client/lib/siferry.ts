import {
  SIFERRY_AGENCY_ID,
  siferryEnabled,
  siferryTerminalByStopId,
} from "@config/multimodal-hubs";

export type SiferryDeparture = {
  tripId: string;
  stopId: string;
  destinationStopId: string;
  departureTime: string;
  arrivalTime: string;
  serviceId: string;
  serviceDate: string;
};

export type SiferryDeparturesPayload = {
  agencyId: string;
  mode: string;
  routeId: string;
  stopId: string;
  stopName: string;
  destinationStopId: string | null;
  destinationName: string | null;
  timezone: string;
  asOf: string;
  scheduleBuiltAt: string;
  departures: SiferryDeparture[];
};

/** Enough boats that the nearby row and terminal card can share one cached response. */
export const SIFERRY_FETCH_LIMIT = 12;
const CACHE_MS = 10 * 60_000;
const FETCH_TIMEOUT_MS = 12_000;

type CacheEntry = { at: number; payload: SiferryDeparturesPayload };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<SiferryDeparturesPayload>>();

export function resetSiferryCache(): void {
  cache.clear();
  inflight.clear();
}

export function upcomingSiferryDepartures(
  departures: readonly SiferryDeparture[],
  now: Date,
  limit: number,
): SiferryDeparture[] {
  const nowMs = now.getTime();
  return departures
    .filter((row) => Date.parse(row.departureTime) >= nowMs)
    .slice(0, limit);
}

export function siferryMinutesAway(iso: string, now: Date): number {
  return Math.max(0, Math.round((Date.parse(iso) - now.getTime()) / 60_000));
}

/**
 * Next SI Ferry boats from one terminal. Cached in memory so bus polls never
 * trigger another ferry request. Failures stay local: callers catch them.
 */
export async function fetchSiferryDepartures(
  stopId: string,
  limit: number = SIFERRY_FETCH_LIMIT,
): Promise<SiferryDeparturesPayload> {
  if (!siferryEnabled()) {
    throw new Error("SI Ferry is not enabled");
  }
  if (!siferryTerminalByStopId(stopId)) {
    throw new Error(`Unknown SI Ferry terminal ${stopId}`);
  }
  const key = `${stopId}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.payload;
  const pending = inflight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const params = new URLSearchParams({
      stopId,
      limit: String(limit),
      agency: SIFERRY_AGENCY_ID,
    });
    const response = await fetch(`/api/schedule/departures?${params}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Ferry schedule ${response.status}`);
    }
    const payload = (await response.json()) as SiferryDeparturesPayload;
    cache.set(key, { at: Date.now(), payload });
    return payload;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, request);
  return request;
}
