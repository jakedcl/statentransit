import {
  NETWORK_MAP_AGENCY_ID,
  NETWORK_MAP_ROUTE_SHORT_NAMES,
} from "../../config/network-map";
import { cachedFetch } from "./cache";
import {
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

const BUNDLE_CACHE_URL = "https://statentransit.internal/cache/network-vehicles-v1";

export type NetworkVehiclesPayload = {
  asOf: string;
  fetchedAt: string;
  source: "live" | "fixture" | "mixed";
  routes: string[];
  vehicles: CompactNetworkVehicle[];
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

async function buildNetworkVehiclesResponse(
  env: MtaEnv,
  ttlSeconds: number,
): Promise<Response> {
  const fetchedAt = new Date().toISOString();
  const routes = [...NETWORK_MAP_ROUTE_SHORT_NAMES];
  const partialErrors: string[] = [];
  const batches: CompactNetworkVehicle[][] = [];
  let liveCount = 0;
  let fixtureCount = 0;

  await Promise.all(
    routes.map(async (shortName) => {
      const lineRef = normalizeLineRef(shortName, NETWORK_MAP_AGENCY_ID);
      const url = buildVehicleMonitoringUrl(lineRef);
      const fixtureKey = `${url.pathname}:${lineRef}`;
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

  const vehicles = mergeCompactVehicles(batches);
  const source: NetworkVehiclesPayload["source"] =
    liveCount > 0 && fixtureCount > 0
      ? "mixed"
      : liveCount > 0
        ? "live"
        : "fixture";

  const body: NetworkVehiclesPayload = {
    asOf: fetchedAt,
    fetchedAt,
    source,
    routes,
    vehicles,
    ...(partialErrors.length ? { partialErrors } : {}),
  };

  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${ttlSeconds}`,
    },
  });
}