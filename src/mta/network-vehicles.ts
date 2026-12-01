import { DEFAULT_ROUTE_SHORTCUTS } from "../../config/favorites";
import {
  matchesNetworkMapRoute,
  NETWORK_MAP_AGENCY_ID,
  NETWORK_VEHICLE_BATCH_SIZE,
  NETWORK_VEHICLE_BATCH_STAGGER_MS,
  NETWORK_VEHICLE_OPERATOR_REF,
  NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS,
} from "../../config/network-map";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { networkMapData, networkMapRouteList } from "../gtfs/network-map-data";
import { cachedFetch } from "./cache";
import {
  buildVehicleMonitoringOperatorUrl,
  buildVehicleMonitoringUrl,
  fetchMtaJson,
  normalizeLineRef,
} from "./client";
import { loadFixture, usingFixtureMode } from "./load-fixture";
import { parseVehicleMonitoringResponse } from "./parse-siri";
import {
  compactVehiclesWithDebug,
  countVehiclesByRoute,
  mergeCompactVehicles,
  toCompactVehicle,
  type CompactFilterDebug,
  type CompactNetworkVehicle,
} from "./compact-vehicles";
import type { MtaEnv } from "./client";

const BUNDLE_CACHE_URL = "https://statentransit.internal/cache/network-vehicles-v4";

export type NetworkVehiclesFeedStatus =
  | "ok"
  | "degraded"
  | "operator_failed"
  | "partial";

export type NetworkVehiclesDebug = CompactFilterDebug & {
  operatorVehicleCount: number;
  usedBatchedFallback: boolean;
  vehiclesByRoute: Record<string, number>;
};

export type NetworkVehiclesPayload = {
  asOf: string;
  fetchedAt: string;
  source: "live" | "fixture" | "mixed";
  routes: string[];
  vehicles: CompactNetworkVehicle[];
  upstreamCalls: number;
  fetchMode: "operator" | "batched-lines" | "operator-then-batched";
  feedStatus: NetworkVehiclesFeedStatus;
  partialErrors?: string[];
  debug?: NetworkVehiclesDebug;
};

export type FetchNetworkVehiclesOpts = {
  debug?: boolean;
};

export async function fetchNetworkVehicles(
  env: MtaEnv,
  ttlSeconds: number,
  opts?: FetchNetworkVehiclesOpts,
): Promise<Response> {
  if (opts?.debug) {
    return buildNetworkVehiclesResponse(env, ttlSeconds, opts);
  }
  const cacheRequest = new Request(BUNDLE_CACHE_URL);
  return cachedFetch(
    cacheRequest,
  async () => buildNetworkVehiclesResponse(env, ttlSeconds),
    ttlSeconds,
  );
}

function configuredRoutes(): string[] {
  return networkMapRouteList(networkMapData);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function simNetworkInService(now = new Date()): boolean {
  return computeAllRouteStatuses(now).some(
    (r) => matchesNetworkMapRoute(r.shortName) && r.running,
  );
}

function batchedFallbackLines(env: MtaEnv, now = new Date()): string[] {
  if (usingFixtureMode(env)) {
    return configuredRoutes().filter(matchesNetworkMapRoute);
  }
  const running = computeAllRouteStatuses(now)
    .filter((r) => r.running && matchesNetworkMapRoute(r.shortName))
    .map((r) => r.shortName);
  if (running.length > 0) return running;
  return [...DEFAULT_ROUTE_SHORTCUTS];
}

function mergeFetchSources(
  a: NetworkVehiclesPayload["source"],
  b: NetworkVehiclesPayload["source"],
): NetworkVehiclesPayload["source"] {
  if (a === b) return a;
  return "mixed";
}

function resolveFeedStatus(
  vehicles: CompactNetworkVehicle[],
  partialErrors: string[],
  operatorFailed: boolean,
  now: Date,
): NetworkVehiclesFeedStatus {
  if (partialErrors.length > 0) return "partial";
  if (vehicles.length > 0) return "ok";
  if (operatorFailed) return "operator_failed";
  if (simNetworkInService(now)) return "degraded";
  return "ok";
}

async function fetchOperatorVehicles(
  env: MtaEnv,
): Promise<{
  vehicles: CompactNetworkVehicle[];
  source: "live" | "fixture";
  filterDebug: CompactFilterDebug;
}> {
  const url = buildVehicleMonitoringOperatorUrl(NETWORK_VEHICLE_OPERATOR_REF);
  const fixtureKey = `${url.pathname}:operator=${NETWORK_VEHICLE_OPERATOR_REF}`;
  const { data, source } = await fetchMtaJson(env, url, fixtureKey, loadFixture);
  const parsed = parseVehicleMonitoringResponse(data);
  const { vehicles, debug } = compactVehiclesWithDebug(parsed.vehicles);
  return { vehicles, source, filterDebug: debug };
}

async function fetchBatchedLineVehicles(
  env: MtaEnv,
  lines: string[],
): Promise<{
  vehicles: CompactNetworkVehicle[];
  source: "live" | "fixture" | "mixed";
  upstreamCalls: number;
  partialErrors: string[];
}> {
  const partialErrors: string[] = [];
  const batches: CompactNetworkVehicle[][] = [];
  let liveCount = 0;
  let fixtureCount = 0;
  let upstreamCalls = 0;

  for (let i = 0; i < lines.length; i += NETWORK_VEHICLE_BATCH_SIZE) {
    if (i > 0) await sleep(NETWORK_VEHICLE_BATCH_STAGGER_MS);
    const chunk = lines.slice(i, i + NETWORK_VEHICLE_BATCH_SIZE);
    await Promise.all(
      chunk.map(async (shortName) => {
        const lineRef = normalizeLineRef(shortName, NETWORK_MAP_AGENCY_ID);
        const url = buildVehicleMonitoringUrl(lineRef);
        const fixtureKey = `${url.pathname}:${lineRef}`;
        upstreamCalls++;
        try {
          const { data, source } = await fetchMtaJson(
            env,
            url,
            fixtureKey,
            loadFixture,
          );
          if (source === "live") liveCount++;
          else fixtureCount++;
          const parsed = parseVehicleMonitoringResponse(data);
          const compact = parsed.vehicles
            .map((v) =>
              toCompactVehicle({
                ...v,
                routeShortName: v.routeShortName || shortName,
              }),
            )
            .filter((v): v is CompactNetworkVehicle => v !== null);
          batches.push(compact);
        } catch {
          if (usingFixtureMode(env)) {
            fixtureCount++;
            batches.push([]);
            return;
          }
          partialErrors.push(shortName);
        }
      }),
    );
  }

  const source: "live" | "fixture" | "mixed" =
    liveCount > 0 && fixtureCount > 0
      ? "mixed"
      : liveCount > 0
        ? "live"
        : "fixture";

  return {
    vehicles: mergeCompactVehicles(batches),
    source,
    upstreamCalls,
    partialErrors,
  };
}

async function loadNetworkVehicleFeed(
  env: MtaEnv,
  now: Date,
): Promise<{
  vehicles: CompactNetworkVehicle[];
  source: NetworkVehiclesPayload["source"];
  upstreamCalls: number;
  fetchMode: NetworkVehiclesPayload["fetchMode"];
  partialErrors: string[];
  operatorFailed: boolean;
  usedBatchedFallback: boolean;
  filterDebug: CompactFilterDebug;
}> {
  try {
    const operator = await fetchOperatorVehicles(env);
    let vehicles = operator.vehicles;
    let source: NetworkVehiclesPayload["source"] = operator.source;
    let upstreamCalls = 1;
    let fetchMode: NetworkVehiclesPayload["fetchMode"] = "operator";
    let partialErrors: string[] = [];
    let usedBatchedFallback = false;

    if (vehicles.length === 0) {
      usedBatchedFallback = true;
      const lines = batchedFallbackLines(env, now);
      const batched = await fetchBatchedLineVehicles(env, lines);
      vehicles = batched.vehicles;
      upstreamCalls += batched.upstreamCalls;
      partialErrors = batched.partialErrors;
      fetchMode = "operator-then-batched";
      source = mergeFetchSources(source, batched.source);
    }

    return {
      vehicles,
      source,
      upstreamCalls,
      fetchMode,
      partialErrors,
      operatorFailed: false,
      usedBatchedFallback,
      filterDebug: operator.filterDebug,
    };
  } catch {
    const lines = batchedFallbackLines(env, now);
    const batched = await fetchBatchedLineVehicles(env, lines);
    return {
      vehicles: batched.vehicles,
      source: batched.source,
      upstreamCalls: batched.upstreamCalls,
      fetchMode: "batched-lines",
      partialErrors: batched.partialErrors,
      operatorFailed: true,
      usedBatchedFallback: false,
      filterDebug: {
        rawCount: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        firstRejects: [],
      },
    };
  }
}

export async function buildNetworkVehiclesResponse(
  env: MtaEnv,
  ttlSeconds: number,
  opts?: FetchNetworkVehiclesOpts,
): Promise<Response> {
  const now = new Date();
  const fetchedAt = now.toISOString();
  const routes = configuredRoutes();

  const {
    vehicles,
    source,
    upstreamCalls,
    fetchMode,
    partialErrors,
    operatorFailed,
    usedBatchedFallback,
    filterDebug,
  } = await loadNetworkVehicleFeed(env, now);

  const feedStatus = resolveFeedStatus(
    vehicles,
    partialErrors,
    operatorFailed,
    now,
  );

  const effectiveTtl =
    vehicles.length === 0
      ? Math.min(ttlSeconds, NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS)
      : ttlSeconds;

  const body: NetworkVehiclesPayload = {
    asOf: fetchedAt,
    fetchedAt,
    routes,
    vehicles,
    source,
    upstreamCalls,
    fetchMode,
    feedStatus,
    ...(partialErrors.length ? { partialErrors } : {}),
  };

  if (opts?.debug) {
    body.debug = {
      ...filterDebug,
      operatorVehicleCount: filterDebug.acceptedCount,
      usedBatchedFallback,
      vehiclesByRoute: countVehiclesByRoute(vehicles),
    };
  }

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${effectiveTtl}`,
    },
  });
}