/** GTFS `route_short_name` prefix for routes on the network map (Staten Island SIM today). */
export const NETWORK_MAP_ROUTE_PREFIX = "SIM";

export const NETWORK_MAP_AGENCY_ID = "MTA NYCT";

/**
 * SIRI OperatorRef values to try for agency-wide vehicle feeds (first match wins).
 * SIM live data uses `MTA NYCT` on journeys; `MTA` alone often returns an empty VM response.
 */
export const NETWORK_VEHICLE_OPERATOR_REFS = ["MTA NYCT", "MTA"] as const;

/** @deprecated use NETWORK_VEHICLE_OPERATOR_REFS */
export const NETWORK_VEHICLE_OPERATOR_REF = NETWORK_VEHICLE_OPERATOR_REFS[0];

/** Worker Cache API TTL for bundled vehicle positions (seconds). */
export const NETWORK_VEHICLES_CACHE_TTL_SECONDS = 15;

/** Do not cache a zero-vehicle bundle longer than this (seconds). */
export const NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS = 5;

/** Client poll interval while tab is visible (milliseconds). */
export const NETWORK_VEHICLES_POLL_MS = 30_000;

/** Drop bus markers older than this (seconds since SIRI observation). */
export const NETWORK_VEHICLE_STALE_SECONDS = 180;

/** Stagger between batched per-line VM calls when the operator feed is unavailable. */
export const NETWORK_VEHICLE_BATCH_STAGGER_MS = 120;

export const NETWORK_VEHICLE_BATCH_SIZE = 4;

export function matchesNetworkMapRoute(shortName: string): boolean {
  return shortName.startsWith(NETWORK_MAP_ROUTE_PREFIX);
}