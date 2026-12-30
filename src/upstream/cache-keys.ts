/** Normalized cache keys for upstream JSON, namespaced by registry `agency.id`. */

import { DEFAULT_AGENCY_ID } from "../../config/agencies.ts";

const INTERNAL_ORIGIN = "https://statentransit.internal";

export function agencyCachePrefix(agencyId: string = DEFAULT_AGENCY_ID): string {
  return `${INTERNAL_ORIGIN}/agency/${encodeURIComponent(agencyId.trim())}`;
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
  siriAgencyRef: string,
  query: string | undefined,
  agencyId: string = DEFAULT_AGENCY_ID,
): string {
  const agency = siriAgencyRef.trim();
  const q = query?.toLowerCase().trim().replace(/\s+/g, " ").slice(0, 80) ?? "";
  const qPart = q ? `?q=${encodeURIComponent(q)}` : "";
  return `${agencyCachePrefix(agencyId)}/agency-routes/${encodeURIComponent(agency)}${qPart}`;
}

export function networkVehiclesCacheKey(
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

export function scheduleDeparturesCacheKey(
  agencyId: string,
  input: {
    stopId: string;
    limit: number;
    destinationStopId: string;
    atBucket: string;
  },
): string {
  const params = new URLSearchParams({
    stopId: input.stopId,
    limit: String(input.limit),
    dest: input.destinationStopId,
    at: input.atBucket,
  });
  return `${agencyCachePrefix(agencyId)}/schedule/departures?${params}`;
}
