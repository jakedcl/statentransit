import { isOnStatenIsland } from "./borough.ts";
import type { GeoStop } from "../src/gtfs/schedule-data.ts";
import {
  routesAtStopForDirection,
  type RouteDirectionStops,
} from "./travel-direction-filter.ts";
import { alightStopsSource, boardStopsSource } from "./stop-route-service.ts";

export type RouteDirectionPatterns = Record<
  string,
  Record<string, Array<{ patternId: string; stopIds: string[] }>>
>;

/** Patterns + stops used to classify Manhattan vs Staten Island travel. */
export type RouteTravelSemanticSource = {
  stops?: Record<string, GeoStop>;
  routeDirectionStops?: RouteDirectionStops;
  routeDirectionBoardStops?: RouteDirectionStops;
  routeDirectionAlightStops?: RouteDirectionStops;
  routeDirectionPatterns?: RouteDirectionPatterns;
};

/**
 * Filter axis: 0 = toward Manhattan, 1 = toward Staten Island.
 * This is the same encoding as `gtfsDirectionIdForTravelFilter`, not raw GTFS
 * `direction_id` (which can disagree per route).
 */
export type SemanticTravelDirectionId = 0 | 1;

export function semanticDirectionFromTerminal(
  terminal: Pick<GeoStop, "lat" | "lon"> | null | undefined,
): SemanticTravelDirectionId | null {
  if (!terminal) return null;
  return isOnStatenIsland(terminal.lat, terminal.lon) ? 1 : 0;
}

function longestPattern(
  patterns: Array<{ stopIds: string[] }> | undefined,
): string[] | null {
  if (!patterns?.length) return null;
  let best = patterns[0]!.stopIds;
  for (const p of patterns.slice(1)) {
    if (p.stopIds.length > best.length) best = p.stopIds;
  }
  return best;
}

export function semanticDirectionForRouteGtfs(
  source: RouteTravelSemanticSource,
  route: string,
  gtfsDirectionId: 0 | 1,
): SemanticTravelDirectionId | null {
  const patterns =
    source.routeDirectionPatterns?.[route]?.[String(gtfsDirectionId)];
  const stopIds = longestPattern(patterns);
  if (!stopIds?.length) return null;
  const terminal = source.stops?.[stopIds[stopIds.length - 1]!];
  return semanticDirectionFromTerminal(terminal);
}

export function gtfsDirectionsForRouteAtStop(
  stopId: string,
  route: string,
  routeDirectionStops: RouteDirectionStops,
  inScope: (route: string) => boolean,
): (0 | 1)[] {
  const dirs: (0 | 1)[] = [];
  for (const d of [0, 1] as const) {
    if (
      routesAtStopForDirection(stopId, d, routeDirectionStops, inScope).includes(
        route,
      )
    ) {
      dirs.push(d);
    }
  }
  return dirs;
}

export function semanticDirectionsAtStop(
  stopId: string,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): Set<SemanticTravelDirectionId> {
  const out = new Set<SemanticTravelDirectionId>();
  const byRoute = boardStopsSource(source);
  for (const route of Object.keys(byRoute)) {
    if (!inScope(route)) continue;
    for (const gtfsDir of gtfsDirectionsForRouteAtStop(
      stopId,
      route,
      byRoute,
      inScope,
    )) {
      const semantic = semanticDirectionForRouteGtfs(source, route, gtfsDir);
      if (semantic === 0 || semantic === 1) out.add(semantic);
    }
  }
  return out;
}

export function semanticAlightDirectionsAtStop(
  stopId: string,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): Set<SemanticTravelDirectionId> {
  const out = new Set<SemanticTravelDirectionId>();
  const byRoute = alightStopsSource(source);
  for (const route of Object.keys(byRoute)) {
    if (!inScope(route)) continue;
    for (const gtfsDir of gtfsDirectionsForRouteAtStop(
      stopId,
      route,
      byRoute,
      inScope,
    )) {
      const semantic = semanticDirectionForRouteGtfs(source, route, gtfsDir);
      if (semantic === 0 || semantic === 1) out.add(semantic);
    }
  }
  return out;
}

export function nearbyStopDirectionLabel(
  stopId: string,
  filter: import("./travel-direction-filter.ts").TravelDirectionFilter,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
  fallbackCommuteLabel: string,
): string {
  if (filter === "to_manhattan") return "To Manhattan";
  if (filter === "to_staten_island") return "To Staten Island";
  const legs = semanticDirectionsAtStop(stopId, source, inScope);
  if (legs.size === 1) {
    return legs.has(0) ? "To Manhattan" : "To Staten Island";
  }
  if (legs.size === 0) {
    const dropOff = semanticAlightDirectionsAtStop(stopId, source, inScope);
    if (dropOff.size === 1) {
      return dropOff.has(0) ? "To Manhattan" : "To Staten Island";
    }
  }
  return fallbackCommuteLabel;
}

/** First words of every Manhattan sign on the SIM lines; all other SIM signs are Staten Island. */
const MANHATTAN_SIGN =
  /^(?:MANHATTAN|MIDTOWN|DOWNTOWN|GREENWICH|SOHO|WALL|BATTERY|CHURCH|WORTH|WATER|HOUSTON|CENTRAL PARK|[EW] \d+)\b/;

/**
 * SIM `direction_id` from a bus's destination sign, for feeds that leave the direction out
 * ("MIDTOWN via CHURCH ST via 6 AV" → 0). The street names after "via" say nothing.
 */
export function directionIdFromSign(sign: string | null | undefined): 0 | 1 | null {
  const place = sign?.trim().toUpperCase().split(/\s+VIA\s+/)[0];
  if (!place) return null;
  return MANHATTAN_SIGN.test(place) ? 0 : 1;
}

const SI_HEADSIGN =
  /\b(?:STATEN\s+ISLAND|ST\s+GEORGE|FERRY|MARINERS\s+HARBOR|ELTINGVILLE|ANNADALE|TOTTENVILLE|BAYONNE|PORT\s+RICHMOND|GREAT\s+KILLS|GRANT\s+CITY|HUGUENOT)\b/;
const CITY_HEADSIGN =
  /\b(?:MANHATTAN|MIDTOWN|WALL\s+ST|DOWNTOWN|FDR|BATTERY|PARK|LEXINGTON|HOUSTON|CHURCH\s+ST|CENTRAL\s+PARK)\b/;

/** GTFS `direction_id` bucket for route-set dedupe at this stop. */
export function primaryGtfsDirectionForStopDedupe(
  stopId: string,
  filter: import("./travel-direction-filter.ts").TravelDirectionFilter,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): 0 | 1 {
  const wanted = filter === "to_manhattan" ? 0 : filter === "to_staten_island" ? 1 : null;
  const byRoute = boardStopsSource(source);
  const gtfsDirs = new Set<0 | 1>();
  for (const route of Object.keys(byRoute)) {
    if (!inScope(route)) continue;
    for (const gtfsDir of gtfsDirectionsForRouteAtStop(
      stopId,
      route,
      byRoute,
      inScope,
    )) {
      const semantic = semanticDirectionForRouteGtfs(source, route, gtfsDir);
      if (wanted !== null && semantic !== wanted) continue;
      gtfsDirs.add(gtfsDir);
    }
  }
  if (gtfsDirs.size === 1) return [...gtfsDirs][0]!;
  if (gtfsDirs.has(0)) return 0;
  return 1;
}

export function classifyArrivalSemanticDirection(
  input: {
    routeShortName: string;
    destinationName?: string | null;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): SemanticTravelDirectionId | null {
  const route = input.routeShortName?.trim();
  if (!route || !inScope(route)) return null;

  const atStop = gtfsDirectionsForRouteAtStop(
    stopId,
    route,
    source.routeDirectionStops ?? {},
    inScope,
  );
  if (atStop.length === 1) {
    return semanticDirectionForRouteGtfs(source, route, atStop[0]!);
  }

  if (input.directionId === 0 || input.directionId === 1) {
    const fromFeed = semanticDirectionForRouteGtfs(
      source,
      route,
      input.directionId,
    );
    if (fromFeed !== null) return fromFeed;
  }

  const dest = (input.destinationName ?? "").toUpperCase();
  if (SI_HEADSIGN.test(dest)) return 1;
  if (CITY_HEADSIGN.test(dest)) return 0;

  if (atStop.length === 2 && (input.directionId === 0 || input.directionId === 1)) {
    return semanticDirectionForRouteGtfs(source, route, input.directionId);
  }

  return null;
}