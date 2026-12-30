import { getDefaultAgency } from "./agencies.ts";
import {
  NETWORK_MAP_PAN_BOUNDS,
  NETWORK_MAP_ROUTE_BOUNDS,
} from "./network-map-bounds.generated.ts";

const defaultAgency = getDefaultAgency();

/** Fit target: every SIM route polyline, with a hair of margin. */
export const NETWORK_MAP_INITIAL_BOUNDS: [[number, number], [number, number]] = [
  [NETWORK_MAP_ROUTE_BOUNDS.latMin, NETWORK_MAP_ROUTE_BOUNDS.lonMin],
  [NETWORK_MAP_ROUTE_BOUNDS.latMax, NETWORK_MAP_ROUTE_BOUNDS.lonMax],
];

/** Map pan limit — corridor plus breathing room, not open ocean. */
export const NETWORK_MAP_MAX_BOUNDS: [[number, number], [number, number]] = [
  [NETWORK_MAP_PAN_BOUNDS.latMin, NETWORK_MAP_PAN_BOUNDS.lonMin],
  [NETWORK_MAP_PAN_BOUNDS.latMax, NETWORK_MAP_PAN_BOUNDS.lonMax],
];

/** Do not zoom out past the fitted network home view. */
export const NETWORK_MAP_MIN_ZOOM = 10;

/** GTFS `route_short_name` prefix for routes on the network map (default agency). */
export const NETWORK_MAP_ROUTE_PREFIX = defaultAgency.routeShortPrefix;

export const NETWORK_MAP_AGENCY_ID = defaultAgency.siriAgencyRef ?? "MTA NYCT";

/**
 * SIRI OperatorRef values to try for agency-wide vehicle feeds (first match wins).
 * SIM live data uses `MTA NYCT` on journeys; `MTA` alone often returns an empty VM response.
 */
export const NETWORK_VEHICLE_OPERATOR_REFS = ["MTA NYCT", "MTA"] as const;

/** @deprecated use NETWORK_VEHICLE_OPERATOR_REFS */
export const NETWORK_VEHICLE_OPERATOR_REF = NETWORK_VEHICLE_OPERATOR_REFS[0];

/** Worker Cache API TTL for bundled vehicle positions (seconds). */
export const NETWORK_VEHICLES_CACHE_TTL_SECONDS = 30;

/** How long the live board holds arrivals back for the bus feed before sending them without it. */
export const LIVE_BOARD_VEHICLES_WAIT_MS = 2_000;

/**
 * After fresh TTL expires, serve the last good bundle immediately and refresh in the background.
 */
export const NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS = 300;

/** Do not cache a zero-vehicle bundle longer than this (seconds). */
export const NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS = 5;

/** Client poll interval while tab is visible (milliseconds). */
export const NETWORK_VEHICLES_POLL_MS = 30_000;

/** Drop bus markers older than this (seconds since SIRI observation). */
export const NETWORK_VEHICLE_STALE_SECONDS = 180;

/** Stagger between waves of per-line VM calls (the live path fetches every SIM line this way). */
export const NETWORK_VEHICLE_BATCH_STAGGER_MS = 120;

export const NETWORK_VEHICLE_BATCH_SIZE = 9;

/**
 * Max per-line backfill calls in one request. Workers Free caps subrequests at 50
 * (cache calls included); backfilling all 27 SIM lines on top of the operator feed
 * blew that cap and failed the whole response.
 */
export const NETWORK_VEHICLE_MAX_BACKFILL_LINES = 12;

export function matchesNetworkMapRoute(shortName: string): boolean {
  return shortName.startsWith(NETWORK_MAP_ROUTE_PREFIX);
}