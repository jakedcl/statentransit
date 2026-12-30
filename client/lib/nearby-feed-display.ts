import {
  filterMonitoringForDisplay,
} from "@config/nearby-display-dedupe";
import { primaryGtfsDirectionForStopDedupe } from "@config/route-travel-semantic";
import { isInRouteScope } from "@config/scope";
import {
  arrivalMatchesTravelFilter,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { arrivalBoardableAtStop } from "@config/stop-route-service";
import { sortNearbyStopsByService } from "./nearby-stop-service";
import type { GtfsGeoBundle, NearbySimStop, StopMonitoringPayload } from "./types";

function dedupeDirectionForStop(
  stop: NearbySimStop,
  filter: TravelDirectionFilter,
  geo: GtfsGeoBundle,
): 0 | 1 {
  return primaryGtfsDirectionForStopDedupe(
    stop.stopId,
    filter,
    geo,
    isInRouteScope,
  );
}

function filterMonitoringByTravelDirection(
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  filter: TravelDirectionFilter,
  geo: GtfsGeoBundle,
): Partial<Record<string, StopMonitoringPayload | null>> {
  if (filter === "all") return monitoring;
  const out: Partial<Record<string, StopMonitoringPayload | null>> = {
    ...monitoring,
  };
  for (const [stopId, row] of Object.entries(monitoring)) {
    if (!row) continue;
    out[stopId] = {
      ...row,
      arrivals: row.arrivals.filter(
        (a) =>
          arrivalBoardableAtStop(a, stopId, geo) &&
          arrivalMatchesTravelFilter(a, stopId, filter, geo, isInRouteScope),
      ),
    };
  }
  return out;
}

/** Line filter: keep only arrivals on allowed routes (`undefined` = keep all). */
export function filterMonitoringByRoutes(
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  routeAllowed: ((route: string) => boolean) | undefined,
): Partial<Record<string, StopMonitoringPayload | null>> {
  if (!routeAllowed) return monitoring;
  const out: Partial<Record<string, StopMonitoringPayload | null>> = {};
  for (const [stopId, row] of Object.entries(monitoring)) {
    out[stopId] = row
      ? { ...row, arrivals: row.arrivals.filter((a) => routeAllowed(a.routeShortName)) }
      : row;
  }
  return out;
}

export function prepareNearbyArrivalsDisplay(
  stops: NearbySimStop[],
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  filter: TravelDirectionFilter,
  geo: GtfsGeoBundle,
  options: {
    now?: Date;
    monitoringLoading?: boolean;
    /** Layers line filter (`lineFilterPredicate`). */
    routeAllowed?: (route: string) => boolean;
    /** `soonest` sorts stops by their next bus (the Downtown hub). */
    order?: "service" | "soonest";
  } = {},
): { stops: NearbySimStop[]; monitoring: Partial<Record<string, StopMonitoringPayload | null>> } {
  const filteredMonitoring = filterMonitoringByTravelDirection(
    filterMonitoringByRoutes(monitoring, options.routeAllowed),
    filter,
    geo,
  );

  const byDir = new Map<0 | 1, NearbySimStop[]>();
  for (const stop of stops) {
    const dir = dedupeDirectionForStop(stop, filter, geo);
    const list = byDir.get(dir) ?? [];
    list.push(stop);
    byDir.set(dir, list);
  }

  let mergedStops: NearbySimStop[] = [];
  let mergedMonitoring = { ...filteredMonitoring };
  for (const dir of [0, 1] as const) {
    const group = byDir.get(dir);
    if (!group?.length) continue;
    const deduped = filterMonitoringForDisplay(
      group,
      mergedMonitoring,
      dir,
      geo,
    );
    mergedStops = [...mergedStops, ...deduped.stops];
    mergedMonitoring = { ...mergedMonitoring, ...deduped.monitoring };
  }

  mergedStops = sortNearbyStopsByService(mergedStops, mergedMonitoring, {
    now: options.now,
    monitoringLoading: options.monitoringLoading,
    order: options.order,
  });

  return { stops: mergedStops, monitoring: mergedMonitoring };
}