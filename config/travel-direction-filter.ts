import { GTFS_DIRECTION_ID, type CommuteDirection } from "./favorites.ts";
import { networkDirectionLabel } from "./network-direction.ts";

/** Map layers + nearby list filter (default: show both travel directions). */
export type TravelDirectionFilter = "all" | "to_manhattan" | "to_staten_island";

export const TRAVEL_DIRECTION_FILTER_STORAGE_KEY =
  "statentransit.travelDirectionFilter";

export function travelDirectionFilterLabel(
  filter: TravelDirectionFilter,
): string {
  if (filter === "to_manhattan") return "To Manhattan";
  if (filter === "to_staten_island") return "To Staten Island";
  return "All";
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
 * Classify travel direction for a stop arrival using GTFS direction_id when present,
 * otherwise the stop's scheduled directions for that route.
 */
export function classifyArrivalTravelDirection(
  input: {
    routeShortName: string;
    destinationName?: string | null;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  routeDirectionStops: RouteDirectionStops,
  inScope: (route: string) => boolean,
): 0 | 1 | null {
  if (input.directionId === 0 || input.directionId === 1) {
    return input.directionId;
  }
  const route = input.routeShortName?.trim();
  if (!route || !inScope(route)) return null;
  const dirs: (0 | 1)[] = [];
  if (
    routesAtStopForDirection(stopId, 0, routeDirectionStops, inScope).includes(
      route,
    )
  ) {
    dirs.push(0);
  }
  if (
    routesAtStopForDirection(stopId, 1, routeDirectionStops, inScope).includes(
      route,
    )
  ) {
    dirs.push(1);
  }
  if (dirs.length === 1) return dirs[0];
  const dest = (input.destinationName ?? "").toUpperCase();
  if (
    /\bSTATEN\s+ISLAND\b/.test(dest) ||
    /\bST\s+GEORGE\b/.test(dest) ||
    /\bFERRY\b/.test(dest)
  ) {
    return GTFS_DIRECTION_ID.from_city;
  }
  if (
    /\bMANHATTAN\b/.test(dest) ||
    /\bMIDTOWN\b/.test(dest) ||
    /\bWALL\s+ST/.test(dest) ||
    /\bFDR\b/.test(dest)
  ) {
    return GTFS_DIRECTION_ID.to_city;
  }
  return null;
}

export function arrivalMatchesTravelFilter(
  arrival: {
    routeShortName: string;
    destinationName?: string | null;
    directionId?: 0 | 1 | null;
  },
  stopId: string,
  filter: TravelDirectionFilter,
  routeDirectionStops: RouteDirectionStops,
  inScope: (route: string) => boolean,
): boolean {
  const dir = classifyArrivalTravelDirection(
    arrival,
    stopId,
    routeDirectionStops,
    inScope,
  );
  return matchesTravelDirectionFilter(dir, filter);
}

export { networkDirectionLabel };