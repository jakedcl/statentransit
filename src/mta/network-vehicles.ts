import {
  matchesNetworkMapRoute,
  NETWORK_MAP_AGENCY_ID,
  NETWORK_VEHICLE_BATCH_SIZE,
  NETWORK_VEHICLE_MAX_BACKFILL_LINES,
  NETWORK_VEHICLE_BATCH_STAGGER_MS,
  NETWORK_VEHICLE_OPERATOR_REFS,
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

export const NETWORK_VEHICLES_BUNDLE_CACHE_URL =
  "https://statentransit.internal/cache/network-vehicles-v5";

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
  const cacheRequest = new Request(NETWORK_VEHICLES_BUNDLE_CACHE_URL);
  return cachedFetch(
    cacheRequest,
    async () => buildNetworkVehiclesResponse(env, ttlSeconds),
    ttlSeconds,
  );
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function simNetworkInService(now = new Date()): boolean {
  return computeAllRouteStatuses(now).some(
    (r) => matchesNetworkMapRoute(r.shortName) && r.running,
  );
}

function routesMissingFromVehicles(
  vehicles: CompactNetworkVehicle[],
  lines: string[],
): string[] {
  const have = new Set(vehicles.map((v) => v.route));
  return lines.filter((line) => !have.has(line));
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

async function loadNetworkVehicleFeedOperatorFirst(
  env: MtaEnv,
  _now: Date,
): Promise<{
  vehicles: CompactNetworkVehicle[];
  source: NetworkVehiclesPayload["source"];
  upstreamCalls: number;
  fetchMode: NetworkVehiclesPayload["fetchMode"];
  partialErrors: string[];
  operatorFailed: boolean;
  usedBatchedFallback: boolean;
  batchedLinesRequested: number;
  filterDebug: CompactFilterDebug;
}> {
  const mapLines = batchedLinesForNetworkMap(env);

  try {
    const operator = await fetchOperatorVehicles(env);
    let vehicles = operator.vehicles;
    let source: NetworkVehiclesPayload["source"] = operator.source;
    let upstreamCalls = operator.upstreamCalls;
    let fetchMode: NetworkVehiclesPayload["fetchMode"] = "operator";
    let partialErrors: string[] = [];
    let usedBatchedFallback = false;
    let batchedLinesRequested = 0;

    const missing = routesMissingFromVehicles(vehicles, mapLines);
    const linesToFetch = (
      vehicles.length === 0 ? mapLines : missing.length > 0 ? missing : []
    ).slice(0, NETWORK_VEHICLE_MAX_BACKFILL_LINES);

    if (linesToFetch.length > 0) {
      usedBatchedFallback = true;
      batchedLinesRequested = linesToFetch.length;
      const batched = await fetchBatchedLineVehicles(env, linesToFetch);
      vehicles = mergeCompactVehicles([vehicles, batched.vehicles]);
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
      batchedLinesRequested,
      filterDebug: operator.filterDebug,
    };
  } catch {
    const fallbackLines = mapLines.slice(0, NETWORK_VEHICLE_MAX_BACKFILL_LINES);
    const batched = await fetchBatchedLineVehicles(env, fallbackLines);
    return {
      vehicles: batched.vehicles,
      source: batched.source,
      upstreamCalls: batched.upstreamCalls,
      fetchMode: "batched-lines",
      partialErrors: batched.partialErrors,
      operatorFailed: true,
      usedBatchedFallback: true,
      batchedLinesRequested: fallbackLines.length,
      filterDebug: {
        rawCount: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        firstRejects: [],
      },
    };
  }
}

type NetworkVehicleFeed = Awaited<
  ReturnType<typeof loadNetworkVehicleFeedOperatorFirst>
>;

/**
 * Opt-in (`MTA_VEHICLE_FETCH_MODE=lines`): fetch each SIM line in parallel (about 0.7 s for
 * 27 lines, measured) instead of the ~2.7 MB agency-wide feed (~10 s). It makes ~27 upstream
 * calls, which exceeded the Free plan's subrequest limit in production, so the default stays
 * operator-first. Falls back to the agency-wide feed only if every line request failed.
 */
async function loadNetworkVehicleFeed(
  env: MtaEnv,
  now: Date,
): Promise<NetworkVehicleFeed> {
  if (usingFixtureMode(env) || env.MTA_VEHICLE_FETCH_MODE !== "lines") {
    return loadNetworkVehicleFeedOperatorFirst(env, now);
  }
  const mapLines = batchedLinesForNetworkMap(env);
  const batched = await fetchBatchedLineVehicles(env, mapLines);
  if (mapLines.length > 0 && batched.partialErrors.length === mapLines.length) {
    return loadNetworkVehicleFeedOperatorFirst(env, now);
  }
  return {
    vehicles: batched.vehicles,
    source: batched.source,
    upstreamCalls: batched.upstreamCalls,
    fetchMode: "batched-lines",
    partialErrors: batched.partialErrors,
    operatorFailed: false,
    usedBatchedFallback: false,
    batchedLinesRequested: mapLines.length,
    filterDebug: { rawCount: 0, acceptedCount: 0, rejectedCount: 0, firstRejects: [] },
  };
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