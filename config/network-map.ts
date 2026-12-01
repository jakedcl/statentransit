import { DEFAULT_ROUTE_SHORTCUTS } from "./favorites";

/** Routes shown on the network map (defaults match express favorites). */
export const NETWORK_MAP_ROUTE_SHORT_NAMES = [...DEFAULT_ROUTE_SHORTCUTS] as string[];

export const NETWORK_MAP_AGENCY_ID = "MTA NYCT";

/** Worker Cache API TTL for bundled vehicle positions (seconds). */
export const NETWORK_VEHICLES_CACHE_TTL_SECONDS = 12;

/** Client poll interval while tab is visible (milliseconds). */
export const NETWORK_VEHICLES_POLL_MS = 20_000;

/** Drop bus markers older than this (seconds since SIRI observation). */
export const NETWORK_VEHICLE_STALE_SECONDS = 180;