import { DEFAULT_ROUTE_SHORTCUTS, type CommuteDirection } from "@config/favorites";
import type {
  BusAlertsPayload,
  GeocodeResult,
  NearbyRoutesPayload,
  StopsNearbyPayload,
  RoutesStatusPayload,
  StopMonitoringPayload,
  StopSuggestion,
  NetworkMapData,
  NetworkVehiclesPayload,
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

export async function fetchStopsNearby(
  lat: number,
  lon: number,
): Promise<StopsNearbyPayload> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
  });
  return getJson(`/api/stops/nearby?${params}`);
}

export async function fetchBusAlerts(
  routes: string[] = [...DEFAULT_ROUTE_SHORTCUTS],
): Promise<BusAlertsPayload> {
  const params = new URLSearchParams({ routes: routes.join(",") });
  return getJson(`/api/alerts?${params}`);
}

export async function fetchGeocodeSearch(
  q: string,
): Promise<{ results: GeocodeResult[]; message?: string; error?: string }> {
  const params = new URLSearchParams({ q });
  try {
    const response = await fetch(`/api/geocode?${params}`, {
      headers: { Accept: "application/json" },
    });
    const body = (await response.json()) as {
      results?: GeocodeResult[];
      message?: string;
      error?: string;
    };
    return {
      results: body.results ?? [],
      message: body.message,
      error: body.error,
    };
  } catch {
    return {
      results: [],
      error: "network",
      message: "Couldn’t reach address lookup. GTFS stop names still work.",
    };
  }
}

export async function fetchStopSuggestions(
  q: string,
): Promise<StopSuggestion[]> {
  const params = new URLSearchParams({ q });
  try {
    const payload = await getJson<{ results: StopSuggestion[] }>(
      `/api/geocode/stops?${params}`,
    );
    return payload.results;
  } catch {
    return [];
  }
}

export async function fetchNetworkMap(): Promise<NetworkMapData> {
  return getJson("/api/network/map");
}

export async function fetchNetworkVehicles(): Promise<NetworkVehiclesPayload> {
  return getJson("/api/vehicles");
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