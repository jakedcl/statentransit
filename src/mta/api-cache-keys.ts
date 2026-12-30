/** Normalized cache keys for live JSON, always scoped by registry `agency.id`. */

import { DEFAULT_AGENCY_ID, getAgency } from "../../config/agencies";

const CACHE_ORIGIN = "https://statentransit.internal";

export function agencyCachePrefix(agencyId: string = DEFAULT_AGENCY_ID): string {
  return `${CACHE_ORIGIN}/agency/${encodeURIComponent(getAgency(agencyId).id)}`;
}

export function stopMonitoringCacheKey(
  stopId: string,
  useV2: boolean,
  everyBus = false,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  const v = useV2 ? "v2" : "v1";
  return `${agencyCachePrefix(agencyId)}/stop-monitoring/${stopId}/${v}${everyBus ? "/every-bus" : ""}`;
}

export function stopInfoCacheKey(
  stopId: string,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  return `${agencyCachePrefix(agencyId)}/stop-info/${stopId}`;
}

export function vehicleMonitoringCacheKey(
  lineRef: string,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  const norm = lineRef.trim();
  return `${agencyCachePrefix(agencyId)}/vehicle-monitoring/${encodeURIComponent(norm)}`;
}

export function agencyRoutesCacheKey(
  siriAgency: string,
  query: string | undefined,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  const agency = siriAgency.trim();
  const q = query?.toLowerCase().trim().replace(/\s+/g, " ").slice(0, 80) ?? "";
  const qPart = q ? `?q=${encodeURIComponent(q)}` : "";
  return `${agencyCachePrefix(agencyId)}/agency-routes/${encodeURIComponent(agency)}${qPart}`;
}

export function networkVehiclesBundleCacheKey(
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  return `${agencyCachePrefix(agencyId)}/network-vehicles-v8`;
}

export function busAlertsCacheKey(agencyId: string = DEFAULT_AGENCY_ID): string {
  return `${agencyCachePrefix(agencyId)}/bus-gtfs-alerts`;
}

export function tripPlanMonitoringCacheKey(
  stopId: string,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  return `${agencyCachePrefix(agencyId)}/trip-plan/monitoring/${stopId}`;
}
