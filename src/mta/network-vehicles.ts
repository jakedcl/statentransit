import {
  matchesNetworkMapRoute,
  NETWORK_MAP_AGENCY_ID,
  NETWORK_VEHICLE_BATCH_SIZE,
  NETWORK_VEHICLE_BATCH_STAGGER_MS,
  NETWORK_VEHICLE_OPERATOR_REF,
} from "../../config/network-map";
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
  mergeCompactVehicles,
  toCompactVehicle,
  type CompactNetworkVehicle,
} from "./compact-vehicles";
import type { MtaEnv } from "./client";

const BUNDLE_CACHE_URL = "https://statentransit.internal/cache/network-vehicles-v2";

export type NetworkVehiclesPayload = {
  asOf: string;
  fetchedAt: string;
  source: "live" | "fixture" | "mixed";
  routes: string[];
  vehicles: CompactNetworkVehicle[];
  upstreamCalls: number;
  fetchMode: "operator" | "batched-lines";
  partialErrors?: string[];
};

export async function fetchNetworkVehicles(
  env: MtaEnv,
  ttlSeconds: number,
): Promise<Response> {
  const cacheRequest = new Request(BUNDLE_CACHE_URL);
  return cachedFetch(
    cacheRequest,
    () => buildNetworkVehiclesResponse(env, ttlSeconds),
    ttlSeconds,
  );
}

function configuredRoutes(): string[] {
  return networkMapRouteList(networkMapData);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchOperatorVehicles(
  env: MtaEnv,
): Promise<{ vehicles: CompactNetworkVehicle[]; source: "live" | "fixture" }> {
  const url = buildVehicleMonitoringOperatorUrl(NETWORK_VEHICLE_OPERATOR_REF);
  const fixtureKey = `${url.pathname}:operator=${NETWORK_VEHICLE_OPERATOR_REF}`;
  const { data, source } = await fetchMtaJson(env, url, fixtureKey, loadFixture);
  const parsed = parseVehicleMonitoringResponse(data);
  const vehicles = parsed.vehicles
    .map((v) => toCompactVehicle(v))
    .filter((v): v is CompactNetworkVehicle => v !== null);
  return { vehicles, source };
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

async function buildNetworkVehiclesResponse(
  env: MtaEnv,
  ttlSeconds: number,
): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const routes = configuredRoutes();

  let vehicles: CompactNetworkVehicle[] = [];
  let source: NetworkVehiclesPayload["source"] = "fixture";
  let upstreamCalls = 0;
  let fetchMode: NetworkVehiclesPayload["fetchMode"] = "operator";
  let partialErrors: string[] | undefined;

  try {
    const operator = await fetchOperatorVehicles(env);
    vehicles = operator.vehicles;
    source = operator.source;
    upstreamCalls = 1;
    fetchMode = "operator";
  } catch {
    /* batched fallback */
  }

  if (vehicles.length === 0) {
    fetchMode = "batched-lines";
    const activeLines = routes.filter(matchesNetworkMapRoute);
    const batched = await fetchBatchedLineVehicles(env, activeLines);
    vehicles = batched.vehicles;
    source = batched.source;
    upstreamCalls = batched.upstreamCalls;
    if (batched.partialErrors.length) partialErrors = batched.partialErrors;
  }

  const body: NetworkVehiclesPayload = {
    asOf: fetchedAt,
    fetchedAt,
    source,
    routes,
    vehicles,
    upstreamCalls,
    fetchMode,
    ...(partialErrors?.length ? { partialErrors } : {}),
  };

  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${ttlSeconds}`,
    },
  });
}