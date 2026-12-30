/**
 * Ferry landings, nearby geofence, route colors, and planner hints.
 * SI Ferry coordinates match NYC DOT GTFS (`sif:stgeorge`, `sif:whitehall`).
 * NYC Ferry landings match Connexionz GTFS (`nycf:137` at St. George).
 */
import { getAgency } from "./agencies.ts";
import { haversineMeters, METERS_PER_MILE } from "./geo.ts";
import {
  NYCFERRY_LANDINGS,
  NYCFERRY_ROUTES,
  type NycFerryLanding,
} from "./nyc-ferry-landings.ts";

export const SIFERRY_AGENCY_ID = "nyc-dot-siferry";
export const NYCFERRY_AGENCY_ID = "nyc-ferry";
export const FERRY_NEAR_MILES = 0.4;
export const FERRY_NEAR_METERS = FERRY_NEAR_MILES * METERS_PER_MILE;
export const SIFERRY_CROSSING_MINUTES = 25;
export const SIFERRY_ROUTE_COLOR = "#FF8330";
export const NYCFERRY_DEFAULT_ROUTE_COLOR = "#D0006F";

export type FerryAgencyId = typeof SIFERRY_AGENCY_ID | typeof NYCFERRY_AGENCY_ID;

export type FerryLanding = {
  agencyId: FerryAgencyId;
  stopId: string;
  localStopId: string;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
  destinationStopId?: string;
};

export const SIFERRY_TERMINALS: readonly FerryLanding[] = [
  {
    agencyId: SIFERRY_AGENCY_ID,
    stopId: "sif:stgeorge",
    localStopId: "stgeorge",
    name: "St. George Ferry Terminal",
    shortName: "St. George",
    lat: 40.644169,
    lon: -74.072201,
    destinationStopId: "sif:whitehall",
  },
  {
    agencyId: SIFERRY_AGENCY_ID,
    stopId: "sif:whitehall",
    localStopId: "whitehall",
    name: "Whitehall Ferry Terminal",
    shortName: "Whitehall",
    lat: 40.70136,
    lon: -74.012666,
    destinationStopId: "sif:stgeorge",
  },
];

export const NYCFERRY_TERMINALS: readonly FerryLanding[] = NYCFERRY_LANDINGS.map(
  (landing: NycFerryLanding) => ({
    agencyId: NYCFERRY_AGENCY_ID,
    stopId: landing.stopId,
    localStopId: landing.localStopId,
    name: landing.name,
    shortName: landing.shortName,
    lat: landing.lat,
    lon: landing.lon,
  }),
);

const FERRY_ROUTE_COLORS: Record<string, string> = {
  SIF: SIFERRY_ROUTE_COLOR,
  ...Object.fromEntries(NYCFERRY_ROUTES.map((route) => [route.routeId, route.color])),
};

const FERRY_ROUTE_NAMES: Record<string, string> = {
  SIF: "Staten Island Ferry",
  ...Object.fromEntries(NYCFERRY_ROUTES.map((route) => [route.routeId, route.longName])),
};

const siferryByStopId = new Map(SIFERRY_TERMINALS.map((t) => [t.stopId, t]));
const nycferryByStopId = new Map(NYCFERRY_TERMINALS.map((t) => [t.stopId, t]));
const ferryByStopId = new Map<string, FerryLanding>([
  ...siferryByStopId,
  ...nycferryByStopId,
]);

export function siferryEnabled(): boolean {
  return getAgency(SIFERRY_AGENCY_ID).enabled;
}

export function nycferryEnabled(): boolean {
  return getAgency(NYCFERRY_AGENCY_ID).enabled;
}

export function ferryAgencyEnabled(agencyId: string): boolean {
  if (agencyId === SIFERRY_AGENCY_ID) return siferryEnabled();
  if (agencyId === NYCFERRY_AGENCY_ID) return nycferryEnabled();
  return false;
}

/** Shared route color for SI Ferry and NYC Ferry lines and markers. */
export function ferryRouteColor(routeId: string | null | undefined): string {
  if (!routeId) return NYCFERRY_DEFAULT_ROUTE_COLOR;
  return FERRY_ROUTE_COLORS[routeId] ?? NYCFERRY_DEFAULT_ROUTE_COLOR;
}

/**
 * Landing marker color. One serving route uses that route's color; a shared
 * landing (Pier 11, East 34th Street) uses the default NYC Ferry color.
 */
export function ferryLandingColor(
  agencyId: string,
  routeIds?: readonly string[] | null,
): string {
  if (agencyId === SIFERRY_AGENCY_ID) return ferryRouteColor("SIF");
  if (routeIds?.length === 1) return ferryRouteColor(routeIds[0]);
  return NYCFERRY_DEFAULT_ROUTE_COLOR;
}

export function ferryRouteName(routeId: string | null | undefined): string {
  if (!routeId) return "NYC Ferry";
  return FERRY_ROUTE_NAMES[routeId] ?? routeId;
}

export function siferryTerminalByStopId(stopId: string): FerryLanding | null {
  return siferryByStopId.get(stopId) ?? null;
}

export function nycferryLandingByStopId(stopId: string): FerryLanding | null {
  return nycferryByStopId.get(stopId) ?? null;
}

/** Landing for either ferry agency, or null when the id is a bus stop. */
export function ferryLandingByStopId(stopId: string): FerryLanding | null {
  const landing = ferryByStopId.get(stopId) ?? null;
  if (!landing) return null;
  return ferryAgencyEnabled(landing.agencyId) ? landing : null;
}

export function isSiferryStopId(stopId: string): boolean {
  return siferryByStopId.has(stopId);
}

export function isNycferryStopId(stopId: string): boolean {
  return nycferryByStopId.has(stopId);
}

export function isFerryStopId(stopId: string): boolean {
  return ferryByStopId.has(stopId);
}

function closestLanding(
  landings: readonly FerryLanding[],
  lat: number,
  lon: number,
  radiusMeters: number,
): FerryLanding | null {
  let best: FerryLanding | null = null;
  let bestD = radiusMeters;
  for (const landing of landings) {
    const d = haversineMeters(lat, lon, landing.lat, landing.lon);
    if (d <= bestD) {
      best = landing;
      bestD = d;
    }
  }
  return best;
}

/** Closest SI Ferry terminal within `radiusMeters`, or null. */
export function nearbySiferryTerminal(
  lat: number,
  lon: number,
  radiusMeters: number = FERRY_NEAR_METERS,
): FerryLanding | null {
  if (!siferryEnabled()) return null;
  return closestLanding(SIFERRY_TERMINALS, lat, lon, radiusMeters);
}

/** Closest NYC Ferry landing within `radiusMeters`, or null. */
export function nearbyNycferryLanding(
  lat: number,
  lon: number,
  radiusMeters: number = FERRY_NEAR_METERS,
): FerryLanding | null {
  if (!nycferryEnabled()) return null;
  return closestLanding(NYCFERRY_TERMINALS, lat, lon, radiusMeters);
}

/** Nearby ferry landings for every enabled ferry agency, closest first. */
export function nearbyFerryLandings(
  lat: number,
  lon: number,
  radiusMeters: number = FERRY_NEAR_METERS,
): FerryLanding[] {
  const found: Array<{ landing: FerryLanding; d: number }> = [];
  const siferry = nearbySiferryTerminal(lat, lon, radiusMeters);
  if (siferry) {
    found.push({
      landing: siferry,
      d: haversineMeters(lat, lon, siferry.lat, siferry.lon),
    });
  }
  const nycferry = nearbyNycferryLanding(lat, lon, radiusMeters);
  if (nycferry) {
    found.push({
      landing: nycferry,
      d: haversineMeters(lat, lon, nycferry.lat, nycferry.lon),
    });
  }
  found.sort((a, b) => a.d - b.d);
  return found.map((row) => row.landing);
}

/** Lower Manhattan around Whitehall, used for the planner ferry hint. */
const LOWER_MANHATTAN = { lat: 40.7075, lon: -74.011, radiusMeters: 1200 };

function nearLowerManhattan(lat: number, lon: number): boolean {
  return haversineMeters(lat, lon, LOWER_MANHATTAN.lat, LOWER_MANHATTAN.lon) <=
    LOWER_MANHATTAN.radiusMeters;
}

function nearLanding(
  landing: FerryLanding | null | undefined,
  lat: number,
  lon: number,
): boolean {
  if (!landing) return false;
  return haversineMeters(lat, lon, landing.lat, landing.lon) <= FERRY_NEAR_METERS;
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

const NYCFERRY_ST_GEORGE = nycferryByStopId.get("nycf:137") ?? null;
const NYCFERRY_SG_MANHATTAN_IDS = ["nycf:87", "nycf:136", "nycf:138"] as const;

function nearNycferryStGeorge(lat: number, lon: number): boolean {
  return nearLanding(NYCFERRY_ST_GEORGE, lat, lon);
}

function nearNycferrySgManhattan(lat: number, lon: number): boolean {
  if (nearLowerManhattan(lat, lon)) return true;
  return NYCFERRY_SG_MANHATTAN_IDS.some((stopId) =>
    nearLanding(nycferryByStopId.get(stopId), lat, lon),
  );
}

/**
 * Hint when one end is NYC Ferry St. George and the other is a Manhattan SG landing.
 * Does not change the SIM itinerary.
 */
export function nycferryPlannerHint(
  start: { lat: number; lon: number },
  end: { lat: number; lon: number },
): string | null {
  if (!nycferryEnabled()) return null;
  const startOnSi = nearNycferryStGeorge(start.lat, start.lon);
  const endOnSi = nearNycferryStGeorge(end.lat, end.lon);
  const startInManhattan = nearNycferrySgManhattan(start.lat, start.lon);
  const endInManhattan = nearNycferrySgManhattan(end.lat, end.lon);
  if (startOnSi && endInManhattan) {
    return "The NYC Ferry St. George route to Wall St/Pier 11, Battery Park City, or Midtown West is another way to make this trip.";
  }
  if (endOnSi && startInManhattan) {
    return "The NYC Ferry St. George route from Wall St/Pier 11, Battery Park City, or Midtown West is another way to make this trip.";
  }
  return null;
}

/** Combined ferry planner hints for enabled agencies. */
export function ferryPlannerHint(
  start: { lat: number; lon: number },
  end: { lat: number; lon: number },
): string | null {
  const hints = [siferryPlannerHint(start, end), nycferryPlannerHint(start, end)].filter(
    (hint): hint is string => Boolean(hint),
  );
  return hints.length ? hints.join(" ") : null;
}
