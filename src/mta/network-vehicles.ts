import {
  matchesNetworkMapRoute,
  NETWORK_VEHICLE_OPERATOR_REFS,
  NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS,
  NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS,
} from "../../config/network-map";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { networkMapData, networkMapRouteList } from "../gtfs/network-map-data";
import { MTA_VEHICLE_MONITORING_DETAIL_LEVEL } from "../../config/mta-upstream";
import { cachedFetch, matchCachedResponse } from "./cache";
import {
  readNetworkVehiclesMemory,
  responseFromMemory,
  writeNetworkVehiclesMemory,
} from "./network-vehicles-memory";
import { buildVehicleMonitoringOperatorUrl, fetchMtaJson } from "./client";
import { loadFixture, usingFixtureMode } from "./load-fixture";
import { parseVehicleMonitoringResponse } from "./parse-siri";
import {
  compactVehiclesWithDebug,
  countVehiclesByRoute,
  type CompactFilterDebug,
  type CompactNetworkVehicle,
} from "./compact-vehicles";
import type { MtaEnv } from "./client";

export const NETWORK_VEHICLES_BUNDLE_CACHE_URL =
  "https://statentransit.internal/cache/network-vehicles-v7";

export type NetworkVehiclesFeedStatus =
  | "ok"
  | "degraded"
  | "operator_failed"
  | "partial";

export type NetworkVehiclesDebug = CompactFilterDebug & {
  operatorVehicleCount: number;
  usedBatchedFallback: boolean;
  batchedLinesRequested: number;
  vehiclesByRoute: Record<string, number>;
  vehicleMonitoringDetailLevel: string;
  estimatedSubrequests: number;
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

async function rememberNetworkVehiclesResponse(
  response: Response,
  ttlSeconds: number,
): Promise<void> {
  const body = await response.clone().arrayBuffer();
  writeNetworkVehiclesMemory(
    response,
    body,
    ttlSeconds,
    ttlSeconds + NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS,
  );
}

export async function readStaleNetworkVehiclesResponse(
  _ttlSeconds: number,
): Promise<Response | null> {
  const { stale } = readNetworkVehiclesMemory();
  if (stale) return responseFromMemory(stale, "STALE-MEM");
  const cached = await matchCachedResponse(NETWORK_VEHICLES_BUNDLE_CACHE_URL, {
    allowStale: true,
  });
  if (!cached) return null;
  const headers = new Headers(cached.headers);
  headers.set("X-Cache", "STALE");
  return new Response(cached.body, { status: cached.status, headers });
}

export async function fetchNetworkVehicles(
  env: MtaEnv,
  ttlSeconds: number,
  opts?: FetchNetworkVehiclesOpts,
): Promise<Response> {
  if (opts?.debug) {
    return buildNetworkVehiclesResponse(env, ttlSeconds, opts);
  }

  const { fresh, stale } = readNetworkVehiclesMemory();
  if (fresh) return responseFromMemory(fresh, "HIT-MEM");

  const cacheRequest = new Request(NETWORK_VEHICLES_BUNDLE_CACHE_URL);
  const runCached = () =>
    cachedFetch(
      cacheRequest,
      async () => buildNetworkVehiclesResponse(env, ttlSeconds),
      ttlSeconds,
      { staleWhileRevalidateSeconds: NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS },
    );

  if (stale) {
    const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
    const revalidate = runCached()
      .then((response) => rememberNetworkVehiclesResponse(response, ttlSeconds))
      .catch(() => undefined);
    if (ctx) ctx(revalidate);
    else await revalidate;
    return responseFromMemory(stale, "STALE-MEM");
  }

  const response = await runCached();
  await rememberNetworkVehiclesResponse(response, ttlSeconds);
  return response;
}

function configuredRoutes(): string[] {
  return networkMapRouteList(networkMapData);
}

/** All SIM routes on the network map (not Jake's 7-route commute shortcuts). */
export function batchedLinesForNetworkMap(env: MtaEnv): string[] {
  if (usingFixtureMode(env)) {
    return configuredRoutes().filter(matchesNetworkMapRoute);
  }
  return configuredRoutes().filter(matchesNetworkMapRoute);
}

function simNetworkInService(now = new Date()): boolean {
  return computeAllRouteStatuses(now).some(
    (r) => matchesNetworkMapRoute(r.shortName) && r.running,
  );
}

/** `count` items from `items`, starting `seed * count` places in and wrapping around. */
function rotatingSlice<T>(items: T[], count: number, seed: number): T[] {
  if (items.length === 0 || count <= 0) return [];
  if (count >= items.length) return items.slice();
  const start = (seed * count) % items.length;
  return Array.from(
    { length: count },
    (_, i) => items[(start + i) % items.length]!,
  );
}

/**
 * Pick which lines get a per-line backfill call when there are more candidates than the
 * subrequest cap allows. Taking `candidates.slice(0, cap)` always favours the same
 * (alphabetically early) lines, so the rest never got buses. Instead: lines with a trip
 * on the road or about to leave go first, and both groups rotate with `seed` so every
 * line is reached over a few requests. `deferred` is everything left out this time.
 */
export function chooseBackfillLines(
  candidates: string[],
  activeSoon: ReadonlySet<string>,
  cap: number,
  seed: number,
): { selected: string[]; deferred: string[] } {
  const active = candidates.filter((line) => activeSoon.has(line));
  const idle = candidates.filter((line) => !activeSoon.has(line));
  const selected = rotatingSlice(active, cap, seed);
  if (selected.length < cap) {
    selected.push(...rotatingSlice(idle, cap - selected.length, seed));
  }
  const chosen = new Set(selected);
  return { selected, deferred: candidates.filter((line) => !chosen.has(line)) };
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
  upstreamCalls: number;
}> {
  let best: {
    vehicles: CompactNetworkVehicle[];
    source: "live" | "fixture";
    filterDebug: CompactFilterDebug;
  } | null = null;
  let upstreamCalls = 0;

  for (const operatorRef of NETWORK_VEHICLE_OPERATOR_REFS) {
    const url = buildVehicleMonitoringOperatorUrl(operatorRef);
    const fixtureKey = `${url.pathname}:operator=${operatorRef}`;
    upstreamCalls++;
    try {
      const { data, source } = await fetchMtaJson(
        env,
        url,
        fixtureKey,
        loadFixture,
      );
      const parsed = parseVehicleMonitoringResponse(data);
      const { vehicles, debug } = compactVehiclesWithDebug(parsed.vehicles);
      if (!best || vehicles.length > best.vehicles.length) {
        best = { vehicles, source, filterDebug: debug };
      }
      if (vehicles.length > 0 && operatorRef === NETWORK_VEHICLE_OPERATOR_REFS[0]) {
        break;
      }
    } catch {
      continue;
    }
  }

  if (!best) {
    throw new Error("operator_vehicle_feed_unavailable");
  }

  return { ...best, upstreamCalls };
}

type NetworkVehicleFeed = {
  vehicles: CompactNetworkVehicle[];
  source: NetworkVehiclesPayload["source"];
  upstreamCalls: number;
  fetchMode: NetworkVehiclesPayload["fetchMode"];
  partialErrors: string[];
  operatorFailed: boolean;
  usedBatchedFallback: boolean;
  batchedLinesRequested: number;
  filterDebug: CompactFilterDebug;
};

/**
 * Single agency-wide MTA SIRI call per refresh (no per-line fan-out; stays under Workers
 * subrequest limits). Per-route gaps are not backfilled here — use `/api/routes/:id/vehicles`.
 */
async function loadNetworkVehicleFeed(
  env: MtaEnv,
  _now: Date,
): Promise<NetworkVehicleFeed> {
  try {
    const operator = await fetchOperatorVehicles(env);
    return {
      vehicles: operator.vehicles,
      source: operator.source,
      upstreamCalls: operator.upstreamCalls,
      fetchMode: "operator",
      partialErrors: [],
      operatorFailed: false,
      usedBatchedFallback: false,
      batchedLinesRequested: 0,
      filterDebug: operator.filterDebug,
    };
  } catch {
    return {
      vehicles: [],
      source: usingFixtureMode(env) ? "fixture" : "live",
      upstreamCalls: 0,
      fetchMode: "operator",
      partialErrors: [],
      operatorFailed: true,
      usedBatchedFallback: false,
      batchedLinesRequested: 0,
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
    batchedLinesRequested,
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
      batchedLinesRequested,
      vehiclesByRoute: countVehiclesByRoute(vehicles),
      vehicleMonitoringDetailLevel: MTA_VEHICLE_MONITORING_DETAIL_LEVEL,
      estimatedSubrequests: upstreamCalls,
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