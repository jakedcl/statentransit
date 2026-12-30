/**
 * Staten Island Ferry terminals and the nearby geofence.
 * Coordinates match NYC DOT GTFS (`sif:stgeorge`, `sif:whitehall`).
 */
import { getAgency } from "./agencies.ts";
import { haversineMeters, METERS_PER_MILE } from "./geo.ts";

export const SIFERRY_AGENCY_ID = "nyc-dot-siferry";
export const SIFERRY_NEAR_MILES = 0.4;
export const SIFERRY_NEAR_METERS = SIFERRY_NEAR_MILES * METERS_PER_MILE;
export const SIFERRY_CROSSING_MINUTES = 25;
export const SIFERRY_ROUTE_COLOR = "#FF8330";

export type FerryTerminal = {
  stopId: string;
  localStopId: string;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  destinationStopId: string;
};

export const SIFERRY_TERMINALS: readonly FerryTerminal[] = [
  {
    stopId: "sif:stgeorge",
    localStopId: "stgeorge",
    name: "St. George Ferry Terminal",
    shortName: "St. George",
    lat: 40.644169,
    lon: -74.072201,
    destinationStopId: "sif:whitehall",
  },
  {
    stopId: "sif:whitehall",
    localStopId: "whitehall",
    name: "Whitehall Ferry Terminal",
    shortName: "Whitehall",
    lat: 40.70136,
    lon: -74.012666,
    destinationStopId: "sif:stgeorge",
  },
];

const byStopId = new Map(SIFERRY_TERMINALS.map((t) => [t.stopId, t]));

export function siferryEnabled(): boolean {
  return getAgency(SIFERRY_AGENCY_ID).enabled;
}

export function siferryTerminalByStopId(stopId: string): FerryTerminal | null {
  return byStopId.get(stopId) ?? null;
}

export function isSiferryStopId(stopId: string): boolean {
  return byStopId.has(stopId);
}

/** Closest SI Ferry terminal within `radiusMeters`, or null. */
export function nearbySiferryTerminal(
  lat: number,
  lon: number,
  radiusMeters: number = SIFERRY_NEAR_METERS,
): FerryTerminal | null {
  if (!siferryEnabled()) return null;
  let best: FerryTerminal | null = null;
  let bestD = radiusMeters;
  for (const terminal of SIFERRY_TERMINALS) {
    const d = haversineMeters(lat, lon, terminal.lat, terminal.lon);
    if (d <= bestD) {
      best = terminal;
      bestD = d;
    }
  }
  return best;
}

/** Lower Manhattan around Whitehall, used for the planner ferry hint. */
const LOWER_MANHATTAN = { lat: 40.7075, lon: -74.011, radiusMeters: 1200 };

function nearLowerManhattan(lat: number, lon: number): boolean {
  return haversineMeters(lat, lon, LOWER_MANHATTAN.lat, LOWER_MANHATTAN.lon) <=
    LOWER_MANHATTAN.radiusMeters;
}

/**
 * Hint when one end is at St. George and the other is Whitehall or Lower Manhattan.
 * Does not change the SIM itinerary.
 */
export function siferryPlannerHint(
  start: { lat: number; lon: number },
  end: { lat: number; lon: number },
): string | null {
  if (!siferryEnabled()) return null;
  const startFerry = nearbySiferryTerminal(start.lat, start.lon);
  const endFerry = nearbySiferryTerminal(end.lat, end.lon);
  const startOnSi = startFerry?.localStopId === "stgeorge";
  const endOnSi = endFerry?.localStopId === "stgeorge";
  const startInManhattan =
    startFerry?.localStopId === "whitehall" || nearLowerManhattan(start.lat, start.lon);
  const endInManhattan =
    endFerry?.localStopId === "whitehall" || nearLowerManhattan(end.lat, end.lon);

  if (startOnSi && endInManhattan) {
    return "The free Staten Island Ferry from St. George to Whitehall is another way to make this trip (about 25 min).";
  }
  if (endOnSi && startInManhattan) {
    return "The free Staten Island Ferry from Whitehall to St. George is another way to make this trip (about 25 min).";
  }
  return null;
}
