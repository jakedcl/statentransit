/**
 * Full SIM express network (Staten Island + Manhattan corridors), from committed line geometry.
 * Update via `npm run gtfs:lines` if shapes change materially.
 */
export const NETWORK_MAP_LINE_BOUNDS = {
  latMin: 40.503,
  latMax: 40.781,
  lonMin: -74.253,
  lonMax: -73.969,
} as const;

/** Fit margin for the default all-lines camera (degrees). */
const NETWORK_MAP_INITIAL_MARGIN_DEGREES = 0.02;

/** Extra pan room beyond the network so padded fits still show the edges. */
const NETWORK_MAP_MAX_BOUNDS_MARGIN_DEGREES = 0.12;

export const NETWORK_MAP_INITIAL_BOUNDS: [[number, number], [number, number]] = [
  [
    NETWORK_MAP_LINE_BOUNDS.latMin - NETWORK_MAP_INITIAL_MARGIN_DEGREES,
    NETWORK_MAP_LINE_BOUNDS.lonMin - NETWORK_MAP_INITIAL_MARGIN_DEGREES,
  ],
  [
    NETWORK_MAP_LINE_BOUNDS.latMax + NETWORK_MAP_INITIAL_MARGIN_DEGREES,
    NETWORK_MAP_LINE_BOUNDS.lonMax + NETWORK_MAP_INITIAL_MARGIN_DEGREES,
  ],
];

export const NETWORK_MAP_MAX_BOUNDS: [[number, number], [number, number]] = [
  [
    NETWORK_MAP_LINE_BOUNDS.latMin - NETWORK_MAP_MAX_BOUNDS_MARGIN_DEGREES,
    NETWORK_MAP_LINE_BOUNDS.lonMin - NETWORK_MAP_MAX_BOUNDS_MARGIN_DEGREES,
  ],
  [
    NETWORK_MAP_LINE_BOUNDS.latMax + NETWORK_MAP_MAX_BOUNDS_MARGIN_DEGREES,
    NETWORK_MAP_LINE_BOUNDS.lonMax + NETWORK_MAP_MAX_BOUNDS_MARGIN_DEGREES,
  ],
];

/** MapLibre minZoom: keep the corridor readable without zooming into New Jersey. */
export const NETWORK_MAP_MIN_ZOOM = 9;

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