import { DEFAULT_ROUTE_SHORTCUTS, type CommuteDirection } from "@config/favorites";
import type {
  BusAlertsPayload,
  NearbyRoutesPayload,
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

export async function fetchRoutesStatus(
  direction?: CommuteDirection,
): Promise<RoutesStatusPayload> {
  const q = direction ? `?direction=${direction}` : "";
  return getJson(`/api/routes/status${q}`);
}

export async function fetchNearbyRoutes(
  lat: number,
  lon: number,
  direction: CommuteDirection,
): Promise<NearbyRoutesPayload> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    direction,
  });
  return getJson(`/api/routes/nearby?${params}`);
}

export async function fetchBusAlerts(
  routes: string[] = [...DEFAULT_ROUTE_SHORTCUTS],
): Promise<BusAlertsPayload> {
  const params = new URLSearchParams({ routes: routes.join(",") });
  return getJson(`/api/alerts?${params}`);
}