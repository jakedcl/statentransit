import { GTFS_DIRECTION_ID, type CommuteDirection } from "./favorites.ts";
import { networkDirectionLabel } from "./network-direction.ts";
import {
  classifyArrivalSemanticDirection,
  type RouteTravelSemanticSource,
} from "./route-travel-semantic.ts";

/** Map layers + nearby list filter (default: show both travel directions). */
export type TravelDirectionFilter = "all" | "to_manhattan" | "to_staten_island";

export const TRAVEL_DIRECTION_FILTER_STORAGE_KEY =
  "statentransit.travelDirectionFilter";

export function travelDirectionFilterLabel(
  filter: TravelDirectionFilter,
): string {
  if (filter === "to_manhattan") return "To Manhattan";
  if (filter === "to_staten_island") return "To Staten Island";
  return "Both";
}

/** Layers direction filter is narrowing the map and Nearby lists. */
export function travelDirectionFilterActive(
  filter: TravelDirectionFilter,
): boolean {
  return filter !== "all";
}

/** GTFS `direction_id` for a filter choice, or `null` when both directions apply. */
export function gtfsDirectionIdForTravelFilter(
  filter: TravelDirectionFilter,
): 0 | 1 | null {
  if (filter === "to_manhattan") return GTFS_DIRECTION_ID.to_city;
  if (filter === "to_staten_island") return GTFS_DIRECTION_ID.from_city;
  return null;
}

export function commuteDirectionForTravelFilter(
  filter: TravelDirectionFilter,
): CommuteDirection | null {
  if (filter === "to_manhattan") return "to_city";
  if (filter === "to_staten_island") return "from_city";
  return null;
}

export function travelFilterFromGtfsDirectionId(
  directionId: 0 | 1,
): Exclude<TravelDirectionFilter, "all"> {
  return directionId === GTFS_DIRECTION_ID.from_city
    ? "to_staten_island"
    : "to_manhattan";
}

export function matchesTravelDirectionFilter(
  directionId: 0 | 1 | null | undefined,
  filter: TravelDirectionFilter,
): boolean {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return true;
  if (directionId === 0 || directionId === 1) return directionId === wanted;
  return true;
}

function browserStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | null {
  try {
    const storage = (
      globalThis as {
        localStorage?: {
          getItem(key: string): string | null;
          setItem(key: string, value: string): void;
        };
      }
    ).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

export function readStoredTravelDirectionFilter(): TravelDirectionFilter {
  const raw = browserStorage()?.getItem(TRAVEL_DIRECTION_FILTER_STORAGE_KEY);
  if (raw === "all" || raw === "to_manhattan" || raw === "to_staten_island") {
    return raw;
  }
  return "all";
}

export function persistTravelDirectionFilter(filter: TravelDirectionFilter): void {
  try {
    browserStorage()?.setItem(TRAVEL_DIRECTION_FILTER_STORAGE_KEY, filter);
  } catch {
    /* ignore */
  }
}

export type RouteDirectionStops = Record<string, Record<string, string[]>>;

/** In-scope route short names that serve `stopId` on `directionId`. */
export function routesAtStopForDirection(
  stopId: string,
  directionId: 0 | 1,
  routeDirectionStops: RouteDirectionStops,
  inScope: (route: string) => boolean,
): string[] {
  const routes: string[] = [];
  for (const [route, byDir] of Object.entries(routeDirectionStops)) {
    if (!inScope(route)) continue;
    const list = byDir[String(directionId)] ?? byDir[directionId as unknown as string];
    if (list?.includes(stopId)) routes.push(route);
  }
  routes.sort((a, b) => a.localeCompare(b));
  return routes;
}

/**
 * Classify Manhattan vs Staten Island travel for an arrival (terminal-based per route).
 */
export function classifyArrivalTravelDirection(
  input: {
    routeShortName: string;
    destinationName?: string | null;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): 0 | 1 | null {
  return classifyArrivalSemanticDirection(input, stopId, source, inScope);
}

export function arrivalMatchesTravelFilter(
  arrival: {
    routeShortName: string;
    destinationName?: string | null;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  filter: TravelDirectionFilter,
  source: RouteTravelSemanticSource,
  inScope: (route: string) => boolean,
): boolean {
  const dir = classifyArrivalTravelDirection(arrival, stopId, source, inScope);
  return matchesTravelDirectionFilter(dir, filter);
}

export { networkDirectionLabel };