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
  RouteLayoutPayload,
  StopInfoPayload,
  VehicleMonitoringPayload,
  GtfsGeoBundle,
} from "./types";
import { directionShapesFromLines } from "./bus-route-bearing";
import { ApiError, isNonJsonWorkerResponse } from "./api-errors";
import { STATIC_DATA_MANIFEST } from "@config/static-data-manifest";
import {
  noteAlertsPayload,
  noteStopMonitoring,
  noteVehicleFeed,
} from "./feed-status";
import { notifyServiceBusy } from "./service-busy";
import { stopCode } from "./mta-label";
import type { FeedbackPayload } from "@config/feedback";

/** Live arrivals and map bundles: fail fast instead of endless skeletons. */
export const JSON_FETCH_TIMEOUT_MS = 15_000;

/** Skips the browser's own cache unless told otherwise: an old copy of live data is wrong data. */
async function getJson<T>(
  path: string,
  cache: RequestCache = "no-store",
  timeoutMs: number = JSON_FETCH_TIMEOUT_MS,
): Promise<T> {
  const response = await fetch(path, {
    headers: { Accept: "application/json" },
    cache,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const contentType = response.headers.get("Content-Type");
  const retryHeader = response.headers.get("Retry-After");
  const retryAfterSeconds =
    retryHeader != null && retryHeader.trim() !== "" ? Number(retryHeader) : null;
  if (!response.ok || isNonJsonWorkerResponse(contentType, response.status)) {
    const busy =
      response.status === 429 ||
      response.status === 503 ||
      response.status >= 500 ||
      isNonJsonWorkerResponse(contentType, response.status);
    if (busy) notifyServiceBusy();
    let body: unknown = null;
    if (contentType?.toLowerCase().includes("application/json")) {
      try {
        body = await response.json();
      } catch {
        body = null;
      }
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

/** How long arrivals seen on one screen may stand in on the next while fresh ones load. */
const RECENT_ARRIVALS_MS = 45_000;
const recentArrivals = new Map<string, { payload: StopMonitoringPayload; at: number }>();

function rememberArrivals(stopId: string, payload: StopMonitoringPayload | null): void {
  if (payload) recentArrivals.set(stopId, { payload, at: Date.now() });
}

/** Arrivals another screen just loaded, to draw at once. Callers still fetch. */
export function recentStopMonitoring(stopId: string): StopMonitoringPayload | null {
  const hit = recentArrivals.get(stopId);
  return hit && Date.now() - hit.at < RECENT_ARRIVALS_MS ? hit.payload : null;
}

export async function fetchStopMonitoring(
  stopId: string,
): Promise<StopMonitoringPayload> {
  const payload = await getJson<StopMonitoringPayload>(
    `/api/stops/${encodeURIComponent(stopId)}/monitoring`,
  );
  rememberArrivals(stopId, payload);
  noteStopMonitoring([payload]);
  return payload;
}

/** Every live bus headed to a stop, not just the next few per route, to find one the rider is on. */
export function fetchStopLiveBuses(stopId: string): Promise<StopMonitoringPayload> {
  return getJson(`/api/stops/${encodeURIComponent(stopId)}/monitoring?buses=all`);
}

export async function fetchStopInfo(stopId: string): Promise<StopInfoPayload> {
  return getJson(`/api/stops/${encodeURIComponent(stopId)}`);
}

export type LiveFerryStop = [stopId: string, at: number, skipped?: 1];

export type LiveFerryTrip = {
  id: string;
  canceled?: true;
  boat?: string;
  stops: LiveFerryStop[];
};

export type LiveFerryPayload = {
  at: number;
  feedAt: number | null;
  trips: LiveFerryTrip[] | null;
};

/** NYC Ferry trip updates for the planner. `trips: null` means the feed failed. */
export function fetchLiveFerry(): Promise<LiveFerryPayload> {
  return getJson<LiveFerryPayload>("/api/live/ferry");
}

export async function fetchStopsMonitoring(
  stopIds: string[],
  at?: Date,
): Promise<Record<string, StopMonitoringPayload | null>> {
  const batches: string[][] = [];
  for (let start = 0; start < stopIds.length; start += STOP_MONITORING_BATCH_SIZE) {
    batches.push(stopIds.slice(start, start + STOP_MONITORING_BATCH_SIZE));
  }

  const responses = await Promise.all(batches.map(async (batch) => {
    const params = new URLSearchParams({ ids: batch.join(",") });
    if (at) params.set("at", at.toISOString());
    try {
      return await getJson<Record<string, StopMonitoringPayload | null>>(
        `/api/stops/monitoring?${params}`,
      );
    } catch (error) {
      if (at) throw error;
      return Object.fromEntries(batch.map((id) => [id, null]));
    }
  }));
  const merged: Record<string, StopMonitoringPayload | null> = Object.assign({}, ...responses);
  if (!at) {
    for (const [id, payload] of Object.entries(merged)) rememberArrivals(id, payload);
    noteStopMonitoring(Object.values(merged));
  }
  return merged;
}

// The map and timeline often open together. Share only an in-flight request
// so both see the same stop details without caching live data between polls.
const routeRequests = new Map<string, Promise<VehicleMonitoringPayload>>();

export function fetchRouteVehicles(routeRef: string): Promise<VehicleMonitoringPayload> {
  const pending = routeRequests.get(routeRef);
  if (pending) return pending;
  const request = loadRouteVehicles(routeRef).finally(() => routeRequests.delete(routeRef));
  routeRequests.set(routeRef, request);
  return request;
}

async function loadRouteVehicles(routeRef: string): Promise<VehicleMonitoringPayload> {
  const path = `/api/routes/${encodeURIComponent(routeRef)}/vehicles`;
  let payload: VehicleMonitoringPayload;
  try {
    payload = await getJson<VehicleMonitoringPayload>(path);
  } catch (error) {
    // Retry a dropped connection or gateway timeout once. Leave rate limits
    // and service overload to the normal polling backoff.
    const transient = error instanceof TypeError ||
      (error instanceof DOMException && error.name === "TimeoutError") ||
      (error instanceof ApiError && [502, 504].includes(error.status));
    if (!transient) throw error;
    await new Promise(resolve => setTimeout(resolve, 1000));
    payload = await getJson<VehicleMonitoringPayload>(path);
  }
  noteVehicleFeed(payload.feedStatus === "operator_failed" ? "operator_failed" : "ok");
  return payload;
}

/** Stop lists change with the schedule, not by the minute. */
const ROUTE_LAYOUT_TTL_MS = 10 * 60_000;
type CachedLayout = { at: number; request: Promise<RouteLayoutPayload>; value?: RouteLayoutPayload };
const routeLayouts = new Map<string, CachedLayout>();

function freshLayout(routeRef: string): CachedLayout | undefined {
  const hit = routeLayouts.get(routeRef);
  return hit && Date.now() - hit.at < ROUTE_LAYOUT_TTL_MS ? hit : undefined;
}

/** A layout already in memory, so a route can draw its stops on the first frame. */
export function cachedRouteLayout(routeRef: string): RouteLayoutPayload | null {
  return freshLayout(routeRef)?.value ?? null;
}

export function fetchRouteLayout(routeRef: string): Promise<RouteLayoutPayload> {
  const hit = freshLayout(routeRef);
  if (hit) return hit.request;
  const entry: CachedLayout = {
    at: Date.now(),
    request: getJson<RouteLayoutPayload>(`/api/routes/${encodeURIComponent(routeRef)}/layout`),
  };
  routeLayouts.set(routeRef, entry);
  entry.request.then(
    (value) => {
      entry.value = value;
    },
    () => {
      if (routeLayouts.get(routeRef) === entry) routeLayouts.delete(routeRef);
    },
  );
  return entry.request;
}

export type HealthAgency = {
  ok?: boolean;
  builtAt?: string;
  feedEndDate?: string | null;
};

export type HealthPayload = {
  fixtureMode: boolean;
  scheduleBuiltAt?: string;
  scheduleCoverageStart?: string;
  scheduleCoverageEnd?: string;
  scheduleReliable?: boolean;
  agencies?: {
    siferry?: HealthAgency;
    nycferry?: HealthAgency;
  };
};

let lastHealth: HealthPayload | null = null;

/** The last health answer, so a banner it causes is there at once when a page opens again. */
export function loadedHealth(): HealthPayload | null {
  return lastHealth;
}

export async function fetchHealth(): Promise<HealthPayload> {
  return (lastHealth = await getJson<HealthPayload>("/api/health"));
}

export async function fetchRoutesStatus(
  direction?: CommuteDirection,
): Promise<RoutesStatusPayload> {
  const q = direction ? `?direction=${direction}` : "";
  return getJson(`/api/routes/status${q}`);
}

const activeRouteRequests = new Map<
  string,
  Promise<{ routes: string[]; byDirection?: [string[], string[]] }>
>();

/** Routes with a scheduled departure in the service window (every SIM route). */
export async function fetchActiveRoutes(
  travelDirection: import("@config/travel-direction-filter").TravelDirectionFilter = "all",
  at?: Date,
): Promise<{ routes: string[]; byDirection?: [string[], string[]] }> {
  const q =
    travelDirection !== "all"
      ? `?travelDirection=${encodeURIComponent(travelDirection)}`
      : "";
  const time = at ? `${q ? "&" : "?"}at=${encodeURIComponent(at.toISOString())}` : "";
  const path = `/api/routes/active${q}${time}`;
  const pending = activeRouteRequests.get(path);
  if (pending) return pending;
  const request = getJson<{ routes: string[]; byDirection?: [string[], string[]] }>(path).finally(
    () => activeRouteRequests.delete(path),
  );
  activeRouteRequests.set(path, request);
  return request;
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
  const payload = await getJson<BusAlertsPayload>(`/api/alerts?${params}`);
  noteAlertsPayload(payload);
  return payload;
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
  return getJson(STATIC_DATA_MANIFEST.networkMap, "force-cache");
}

let networkLinesPromise: Promise<NetworkMapLinesPayload> | null = null;

export async function fetchNetworkMapLines(): Promise<NetworkMapLinesPayload> {
  networkLinesPromise ??= getJson<NetworkMapLinesPayload>(
    STATIC_DATA_MANIFEST.networkLines,
    "force-cache",
  ).then((payload) => ({
    ...payload,
    directionShapes: directionShapesFromLines(payload.lines),
  }));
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
  try {
    const payload = await getJson<NetworkVehiclesPayload>(
      "/api/vehicles",
      undefined,
      NETWORK_VEHICLES_CLIENT_TIMEOUT_MS,
    );
    noteVehicleFeed(
      payload.error || payload.feedStatus === "operator_failed"
        ? "operator_failed"
        : (payload.feedStatus ?? "ok"),
    );
    return payload;
  } catch (error) {
    noteVehicleFeed("operator_failed");
    throw error;
  }
}

export type LiveBoardPayload = {
  asOf: string;
  vehicles: NetworkVehiclesPayload["vehicles"];
  vehiclesFetchedAt: string;
  /** "pending": arrivals came back first and the bus feed is still loading. */
  feedStatus: string;
  monitoring: Record<string, StopMonitoringPayload | null>;
  activeRoutes: string[] | null;
  byDirection?: [string[], string[]];
};

/** Dedupe and drop non-numeric stop ids before Worker batch endpoints. */
export function normalizeStopIdsForMonitoring(stopIds: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of stopIds) {
    const id = stopCode(raw.trim());
    if (!/^\d+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function chunkStopIds(ids: string[]): string[][] {
  const batches: string[][] = [];
  for (let start = 0; start < ids.length; start += STOP_MONITORING_BATCH_SIZE) {
    batches.push(ids.slice(start, start + STOP_MONITORING_BATCH_SIZE));
  }
  return batches;
}

async function fetchLiveBoardPrimary(
  stopIds: string[],
  travelDirection: string,
  opts?: { includeActiveRoutes?: boolean },
): Promise<LiveBoardPayload> {
  const params = new URLSearchParams({
    ids: stopIds.join(","),
    travelDirection,
  });
  if (opts?.includeActiveRoutes) params.set("activeRoutes", "1");
  return getJson<LiveBoardPayload>(
    `/api/live/board?${params}`,
    undefined,
    NETWORK_VEHICLES_CLIENT_TIMEOUT_MS,
  );
}

export async function fetchLiveBoard(
  stopIds: string[],
  travelDirection: string,
  opts?: { includeActiveRoutes?: boolean },
): Promise<LiveBoardPayload> {
  const ids = normalizeStopIdsForMonitoring(stopIds);
  if (ids.length === 0) {
    throw new Error("fetchLiveBoard requires stop ids");
  }
  const batches = chunkStopIds(ids);
  const [firstBatch, ...restBatches] = batches;

  let primary: LiveBoardPayload | null = null;
  let primaryError: unknown;
  try {
    primary = await fetchLiveBoardPrimary(firstBatch, travelDirection, opts);
  } catch (error) {
    primaryError = error;
  }

  const tailIds = restBatches.flat();
  const tailMonitoring =
    tailIds.length > 0 ? await fetchStopsMonitoring(tailIds) : {};

  if (!primary) {
    const [firstMonitoring, vehicles, activeRoutes] = await Promise.all([
      fetchStopsMonitoring(firstBatch),
      fetchNetworkVehicles().catch(
        (): Pick<NetworkVehiclesPayload, "vehicles" | "fetchedAt"> & {
          feedStatus: string;
        } => ({
          vehicles: [],
          fetchedAt: new Date().toISOString(),
          feedStatus: "operator_failed",
        }),
      ),
      opts?.includeActiveRoutes
        ? fetchActiveRoutes(
            travelDirection as import("@config/travel-direction-filter").TravelDirectionFilter,
          )
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    const monitoring = { ...firstMonitoring, ...tailMonitoring };
    const hasMonitoring = Object.values(monitoring).some((row) => row != null);
    if (!hasMonitoring) {
      if (primaryError) throw primaryError;
      throw new Error("fetchLiveBoard returned no stop monitoring");
    }
    noteStopMonitoring(Object.values(monitoring));
    noteVehicleFeed(vehicles.feedStatus ?? "ok");
    const fetchedAt =
      "fetchedAt" in vehicles && vehicles.fetchedAt
        ? vehicles.fetchedAt
        : new Date().toISOString();
    return {
      asOf: new Date().toISOString(),
      vehicles: vehicles.vehicles,
      vehiclesFetchedAt: fetchedAt,
      feedStatus: vehicles.feedStatus ?? "ok",
      monitoring,
      activeRoutes: activeRoutes?.routes ?? null,
      byDirection: activeRoutes?.byDirection,
    };
  }

  const monitoring = { ...(primary.monitoring ?? {}), ...tailMonitoring };
  for (const [id, row] of Object.entries(monitoring)) rememberArrivals(id, row);
  noteStopMonitoring(Object.values(monitoring));
  noteVehicleFeed(primary.feedStatus);
  return { ...primary, monitoring };
}

let gtfsGeoPromise: Promise<GtfsGeoBundle> | null = null;
let gtfsGeoLoaded: GtfsGeoBundle | null = null;

/** The stop catalog if it is already in memory. */
export function loadedGtfsGeoBundle(): GtfsGeoBundle | null {
  return gtfsGeoLoaded;
}

const RESET_GEO_CACHE_KEY = "statentransit.resetGeoCache";

export async function fetchGtfsGeoBundle(): Promise<GtfsGeoBundle> {
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(RESET_GEO_CACHE_KEY) === "1") {
      gtfsGeoPromise = null;
      gtfsGeoLoaded = null;
      localStorage.removeItem(RESET_GEO_CACHE_KEY);
    }
  } catch {
    /* ignore */
  }
  gtfsGeoPromise ??= getJson<GtfsGeoBundle>(STATIC_DATA_MANIFEST.gtfsGeo, "force-cache").then(
    (bundle) => (gtfsGeoLoaded = bundle),
    (error: unknown) => {
      gtfsGeoPromise = null;
      throw error;
    },
  );
  return gtfsGeoPromise;
}

/** Sends the feedback form. Null means it was delivered; otherwise, what to tell the person. */
export async function sendFeedback(payload: FeedbackPayload): Promise<string | null> {
  try {
    const response = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(JSON_FETCH_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (response.ok && body?.ok) return null;
    return body?.error ?? "That didn’t send. Try again in a minute.";
  } catch {
    return navigator.onLine
      ? "That didn’t send. Try again in a minute."
      : "You’re offline. Try again when you’re connected.";
  }
}
