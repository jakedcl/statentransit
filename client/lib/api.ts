import { STOP_MONITORING_BATCH_SIZE } from "@config/arrivals";
import { NETWORK_VEHICLES_CLIENT_TIMEOUT_MS } from "@config/mta-upstream";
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
  NetworkMapLinesPayload,
  NetworkVehiclesPayload,
  TripPlanPayload,
  RouteLayoutPayload,
  StopInfoPayload,
  VehicleMonitoringPayload,
  GtfsGeoBundle,
} from "./types";
import { directionShapesFromLines } from "./bus-route-bearing";
import { ApiError } from "./api-errors";

/** Live arrivals and map bundles: fail fast instead of endless skeletons. */
export const JSON_FETCH_TIMEOUT_MS = 15_000;

async function getJson<T>(
  path: string,
  cache?: RequestCache,
  timeoutMs: number = JSON_FETCH_TIMEOUT_MS,
): Promise<T> {
  const response = await fetch(path, {
    headers: { Accept: "application/json" },
    cache,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const retryHeader = response.headers.get("Retry-After");
  const retryAfterSeconds =
    retryHeader != null && retryHeader.trim() !== "" ? Number(retryHeader) : null;
  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (response.status === 429) {
      throw new ApiError("rate_limited", 429, {
        retryAfterSeconds:
          retryAfterSeconds != null && Number.isFinite(retryAfterSeconds)
            ? retryAfterSeconds
            : null,
        body,
      });
    }
    throw new ApiError(`API ${response.status}`, response.status, { body });
  }
  return (await response.json()) as T;
}

export async function fetchStopMonitoring(
  stopId: string,
): Promise<StopMonitoringPayload> {
  return getJson(`/api/stops/${encodeURIComponent(stopId)}/monitoring`);
}

export async function fetchStopInfo(stopId: string): Promise<StopInfoPayload> {
  return getJson(`/api/stops/${encodeURIComponent(stopId)}`);
}

export async function fetchStopsMonitoring(
  stopIds: string[],
): Promise<Record<string, StopMonitoringPayload | null>> {
  const batches: string[][] = [];
  for (let start = 0; start < stopIds.length; start += STOP_MONITORING_BATCH_SIZE) {
    batches.push(stopIds.slice(start, start + STOP_MONITORING_BATCH_SIZE));
  }

  const responses = await Promise.all(batches.map(async (batch) => {
    const params = new URLSearchParams({ ids: batch.join(",") });
    try {
      return await getJson<Record<string, StopMonitoringPayload | null>>(
        `/api/stops/monitoring?${params}`,
      );
    } catch {
      return Object.fromEntries(batch.map((id) => [id, null]));
    }
  }));
  return Object.assign({}, ...responses);
}

export async function fetchRouteVehicles(
  routeRef: string,
): Promise<VehicleMonitoringPayload> {
  return getJson(`/api/routes/${encodeURIComponent(routeRef)}/vehicles`);
}

export async function fetchRouteLayout(
  routeRef: string,
): Promise<RouteLayoutPayload> {
  return getJson(`/api/routes/${encodeURIComponent(routeRef)}/layout`);
}

export type HealthPayload = {
  fixtureMode: boolean;
  scheduleBuiltAt?: string;
  scheduleCoverageEnd?: string;
  scheduleReliable?: boolean;
};

export async function fetchHealth(): Promise<HealthPayload> {
  return getJson("/api/health");
}

export async function fetchRoutesStatus(
  direction?: CommuteDirection,
): Promise<RoutesStatusPayload> {
  const q = direction ? `?direction=${direction}` : "";
  return getJson(`/api/routes/status${q}`);
}

/** Routes with a scheduled departure in the service window (every SIM route). */
export async function fetchActiveRoutes(
  travelDirection: import("@config/travel-direction-filter").TravelDirectionFilter = "all",
): Promise<{ routes: string[] }> {
  const q =
    travelDirection !== "all"
      ? `?travelDirection=${encodeURIComponent(travelDirection)}`
      : "";
  return getJson(`/api/routes/active${q}`);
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
  scope: "near" | "nearest" = "near",
): Promise<StopsNearbyPayload> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
  });
  if (scope === "nearest") {
    params.set("nearMiles", "nearest");
  }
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
  focus?: { lat: number; lon: number },
): Promise<{ results: GeocodeResult[]; message?: string; error?: string }> {
  const params = new URLSearchParams({ q });
  if (focus && Number.isFinite(focus.lat) && Number.isFinite(focus.lon)) {
    params.set("focusLat", String(focus.lat));
    params.set("focusLon", String(focus.lon));
  }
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
  return getJson("/api/network/map", "no-cache");
}

let networkLinesPromise: Promise<NetworkMapLinesPayload> | null = null;

export async function fetchNetworkMapLines(): Promise<NetworkMapLinesPayload> {
  networkLinesPromise ??= getJson<NetworkMapLinesPayload>("/api/network/lines", "no-cache").then(
    (payload) => ({ ...payload, directionShapes: directionShapesFromLines(payload.lines) }),
  );
  return networkLinesPromise.catch((error: unknown) => {
    networkLinesPromise = null;
    throw error;
  });
}

/** Map metadata + line geometry in parallel (no client-side GeoJSON build). */
export async function fetchNetworkMapBundle(): Promise<{
  map: NetworkMapData;
  lines: NetworkMapLinesPayload;
}> {
  const [map, lines] = await Promise.all([
    fetchNetworkMap(),
    fetchNetworkMapLines(),
  ]);
  return { map, lines };
}

export async function fetchNetworkVehicles(): Promise<NetworkVehiclesPayload> {
  return getJson("/api/vehicles", undefined, NETWORK_VEHICLES_CLIENT_TIMEOUT_MS);
}

let gtfsGeoPromise: Promise<GtfsGeoBundle> | null = null;

const RESET_GEO_CACHE_KEY = "statentransit.resetGeoCache";

export async function fetchGtfsGeoBundle(): Promise<GtfsGeoBundle> {
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(RESET_GEO_CACHE_KEY) === "1") {
      gtfsGeoPromise = null;
      localStorage.removeItem(RESET_GEO_CACHE_KEY);
    }
  } catch {
    /* ignore */
  }
  gtfsGeoPromise ??= getJson<GtfsGeoBundle>("/api/gtfs/geo").catch((error: unknown) => {
    gtfsGeoPromise = null;
    throw error;
  });
  return gtfsGeoPromise;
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