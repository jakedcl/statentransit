import type {
  RoutesStatusPayload,
  StopMonitoringPayload,
  VehicleMonitoringPayload,
} from "./types";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function fetchStopMonitoring(
  stopId: string,
): Promise<StopMonitoringPayload> {
  return getJson(`/api/stops/${encodeURIComponent(stopId)}/monitoring`);
}

export async function fetchRouteVehicles(
  routeRef: string,
): Promise<VehicleMonitoringPayload> {
  return getJson(`/api/routes/${encodeURIComponent(routeRef)}/vehicles`);
}

export async function fetchHealth(): Promise<{ fixtureMode: boolean }> {
  return getJson("/api/health");
}

export async function fetchRoutesStatus(): Promise<RoutesStatusPayload> {
  return getJson("/api/routes/status");
}