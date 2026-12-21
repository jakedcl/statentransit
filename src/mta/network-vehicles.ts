import {
  matchesNetworkMapRoute,
  NETWORK_MAP_AGENCY_ID,
  NETWORK_VEHICLE_BATCH_SIZE,
  NETWORK_VEHICLE_MAX_BACKFILL_LINES,
  NETWORK_VEHICLE_BATCH_STAGGER_MS,
  NETWORK_VEHICLE_OPERATOR_REFS,
  NETWORK_VEHICLES_EMPTY_CACHE_TTL_SECONDS,
  NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS,
} from "../../config/network-map";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { activeRoutesSoon } from "../gtfs/timetable";
import { gtfsTimetable } from "../gtfs/timetable-data";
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
  "https://statentransit.internal/cache/network-vehicles-v6";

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
    { staleWhileRevalidateSeconds: NETWORK_VEHICLES_STALE_WHILE_REVALIDATE_SECONDS },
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

/** Rotate the backfill window every 30 s so successive requests walk through the lines. */
const BACKFILL_ROTATION_MS = 30_000;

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

function pickBackfillLines(
  candidates: string[],
  now: Date,
): { selected: string[]; deferredActive: string[] } {
  if (candidates.length <= NETWORK_VEHICLE_MAX_BACKFILL_LINES) {
    return { selected: candidates, deferredActive: [] };
  }
  const activeSoon = new Set(activeRoutesSoon(gtfsTimetable, now));
  const { selected, deferred } = chooseBackfillLines(
    candidates,
    activeSoon,
    NETWORK_VEHICLE_MAX_BACKFILL_LINES,
    Math.floor(now.getTime() / BACKFILL_ROTATION_MS),
  );
  // Only lines that should have buses count as "partial"; idle lines being skipped is fine.
  return {
    selected,
    deferredActive: deferred.filter((line) => activeSoon.has(line)),
  };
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
  now: Date,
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
    const { selected: linesToFetch, deferredActive } = pickBackfillLines(
      vehicles.length === 0 ? mapLines : missing,
      now,
    );

    if (linesToFetch.length > 0) {
      usedBatchedFallback = true;
      batchedLinesRequested = linesToFetch.length;
      const batched = await fetchBatchedLineVehicles(env, linesToFetch);
      vehicles = mergeCompactVehicles([vehicles, batched.vehicles]);
      upstreamCalls += batched.upstreamCalls;
      partialErrors = [...batched.partialErrors, ...deferredActive];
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
    // Deferred lines are not reported here: any partialErrors would take priority over
    // "operator_failed" in resolveFeedStatus and hide the operator outage from the client.
    const { selected: fallbackLines } = pickBackfillLines(mapLines, now);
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
 * Live default: fetch each SIM line in parallel (~0.7 s for 27 lines) instead of the ~2.7 MB
 * agency-wide feed (~10–15 s). ~27 upstream calls plus cache I/O fits Workers subrequest limits
 * when the slow operator backfill path is not used.
 *
 * Fixture mode keeps operator-first (fixtures match agency-wide dumps). Set
 * `MTA_VEHICLE_FETCH_MODE=operator` to force the agency-wide feed in production.
 */
async function loadNetworkVehicleFeed(
  env: MtaEnv,
  now: Date,
): Promise<NetworkVehicleFeed> {
  if (usingFixtureMode(env) || env.MTA_VEHICLE_FETCH_MODE === "operator") {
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