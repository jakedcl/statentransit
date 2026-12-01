import { DEFAULT_ROUTE_SHORTCUTS, type CommuteDirection } from "@config/favorites";
import type {
  BusAlertsPayload,
  GeocodeResult,
  NearbyRoutesPayload,
  RoutesStatusPayload,
  StopMonitoringPayload,
  StopSuggestion,
  TripPlanPayload,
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

export async function fetchGeocodeSearch(
  q: string,
): Promise<{ results: GeocodeResult[]; message?: string }> {
  const params = new URLSearchParams({ q });
  const response = await fetch(`/api/geocode?${params}`, {
    headers: { Accept: "application/json" },
  });
  const body = (await response.json()) as {
    results?: GeocodeResult[];
    message?: string;
    error?: string;
  };
  if (!response.ok && body.error !== "geocoder_unavailable") {
    throw new Error(`API ${response.status}`);
  }
  return {
    results: body.results ?? [],
    message: body.message,
  };
}

export async function fetchStopSuggestions(
  q: string,
): Promise<StopSuggestion[]> {
  const params = new URLSearchParams({ q });
  const payload = await getJson<{ results: StopSuggestion[] }>(
    `/api/geocode/stops?${params}`,
  );
  return payload.results;
}

export async function fetchTripPlan(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
): Promise<TripPlanPayload> {
  const params = new URLSearchParams({
    startLat: String(startLat),
    startLon: String(startLon),
    endLat: String(endLat),
    endLon: String(endLon),
  });
  return getJson(`/api/trip/plan?${params}`);
}