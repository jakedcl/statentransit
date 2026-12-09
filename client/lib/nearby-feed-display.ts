import { isOnStatenIsland } from "@config/borough";
import {
  filterMonitoringForDisplay,
} from "@config/nearby-display-dedupe";
import { isInRouteScope } from "@config/scope";
import {
  arrivalMatchesTravelFilter,
  gtfsDirectionIdForTravelFilter,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { sortNearbyStopsByService } from "./nearby-stop-service";
import type { GtfsGeoBundle, NearbySimStop, StopMonitoringPayload } from "./types";

function dedupeDirectionForStop(
  stop: NearbySimStop,
  filter: TravelDirectionFilter,
): 0 | 1 {
  const fixed = gtfsDirectionIdForTravelFilter(filter);
  if (fixed !== null) return fixed;
  return isOnStatenIsland(stop.lat, stop.lon) ? 0 : 1;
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
      arrivals: row.arrivals.filter((a) =>
        arrivalMatchesTravelFilter(
          a,
          stopId,
          filter,
          geo.routeDirectionStops,
          isInRouteScope,
        ),
      ),
    };
  }
  return out;
}

export function prepareNearbyArrivalsDisplay(
  stops: NearbySimStop[],
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>,
  filter: TravelDirectionFilter,
  geo: GtfsGeoBundle,
  options: { monitoringLoading?: boolean } = {},
): { stops: NearbySimStop[]; monitoring: Partial<Record<string, StopMonitoringPayload | null>> } {
  const filteredMonitoring = filterMonitoringByTravelDirection(
    monitoring,
    filter,
    geo,
  );

  const byDir = new Map<0 | 1, NearbySimStop[]>();
  for (const stop of stops) {
    const dir = dedupeDirectionForStop(stop, filter);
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
      geo.routeDirectionStops,
    );
    mergedStops = [...mergedStops, ...deduped.stops];
    mergedMonitoring = { ...mergedMonitoring, ...deduped.monitoring };
  }

  mergedStops = sortNearbyStopsByService(mergedStops, mergedMonitoring, {
    monitoringLoading: options.monitoringLoading,
  });

  return { stops: mergedStops, monitoring: mergedMonitoring };
}