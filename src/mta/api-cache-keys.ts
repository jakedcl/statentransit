/** Normalized cache keys for MTA live JSON (ignore unknown query params). */

export function stopMonitoringCacheKey(
  stopId: string,
  useV2: boolean,
  everyBus = false,
): string {
  const v = useV2 ? "v2" : "v1";
  return `https://statentransit.internal/mta/stop-monitoring/${stopId}/${v}${everyBus ? "/every-bus" : ""}`;
}

export function stopInfoCacheKey(stopId: string): string {
  return `https://statentransit.internal/mta/stop-info/${stopId}`;
}

export function vehicleMonitoringCacheKey(lineRef: string): string {
  const norm = lineRef.trim();
  return `https://statentransit.internal/mta/vehicle-monitoring/${encodeURIComponent(norm)}`;
}

export function agencyRoutesCacheKey(
  agencyId: string,
  query: string | undefined,
): string {
  const agency = agencyId.trim();
  const q = query?.toLowerCase().trim().replace(/\s+/g, " ").slice(0, 80) ?? "";
  const qPart = q ? `?q=${encodeURIComponent(q)}` : "";
  return `https://statentransit.internal/mta/agency-routes/${encodeURIComponent(agency)}${qPart}`;
}