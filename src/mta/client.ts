import {
  MTA_OPERATOR_VEHICLE_TIMEOUT_MS,
  MTA_UPSTREAM_TIMEOUT_MS,
  MTA_VEHICLE_MONITORING_DETAIL_LEVEL,
} from "../../config/mta-upstream";
import { maybeRewriteUpstreamUrl, type UpstreamMockEnv } from "../upstream/mock-origin";
import { fixtureFileName } from "./fixtures";

export type MtaEnv = UpstreamMockEnv & {
  MTA_BUSTIME_API_KEY?: string;
  /** Set to "operator" to use the agency-wide vehicle feed instead of per-line fetches. */
  MTA_VEHICLE_FETCH_MODE?: string;
};

type JsonBody = Record<string, unknown>;

const BUSTIME_ORIGIN = "https://bustime.mta.info";

export function buildStopMonitoringUrl(stopId: string, useCancellationApi: boolean): URL {
  const path = useCancellationApi
    ? "/api/2/siri/stop-monitoring.json"
    : "/api/siri/stop-monitoring.json";
  const url = new URL(path, BUSTIME_ORIGIN);
  url.searchParams.set("version", "2");
  url.searchParams.set("MonitoringRef", stopId.startsWith("MTA_") ? stopId : `MTA_${stopId}`);
  return url;
}

export function buildVehicleMonitoringUrl(lineRef: string): URL {
  const url = new URL("/api/siri/vehicle-monitoring.json", BUSTIME_ORIGIN);
  url.searchParams.set("version", "2");
  url.searchParams.set("LineRef", lineRef);
  return url;
}

/** Agency-wide vehicle feed; filter client-side by route prefix. */
export function buildVehicleMonitoringOperatorUrl(
  operatorRef: string,
): URL {
  const url = new URL("/api/siri/vehicle-monitoring.json", BUSTIME_ORIGIN);
  url.searchParams.set("version", "2");
  url.searchParams.set("OperatorRef", operatorRef);
  url.searchParams.set(
    "VehicleMonitoringDetailLevel",
    MTA_VEHICLE_MONITORING_DETAIL_LEVEL,
  );
  return url;
}

export function buildStopInfoUrl(stopId: string): URL {
  const id = stopId.startsWith("MTA_") ? stopId : `MTA_${stopId}`;
  return new URL(`/api/where/stop/${id}.json`, BUSTIME_ORIGIN);
}

export function buildStopsForRouteUrl(lineRef: string): URL {
  const encoded = encodeURIComponent(lineRef);
  return new URL(`/api/where/stops-for-route/${encoded}.json`, BUSTIME_ORIGIN);
}

export function buildAgencyRoutesUrl(agencyId: string): URL {
  const encoded = encodeURIComponent(agencyId);
  return new URL(`/api/where/routes-for-agency/${encoded}.json`, BUSTIME_ORIGIN);
}

export function normalizeLineRef(
  routeShortOrLineRef: string,
  agencyId = "MTA NYCT",
): string {
  const decoded = decodeURIComponent(routeShortOrLineRef).trim();
  if (decoded.includes(" ")) return decoded;
  if (decoded.includes("_") && decoded.startsWith("MTA")) {
    return decoded.replace("MTA_NYCT_", "MTA NYCT_");
  }
  const shortName = decoded.replace(/^MTA NYCT_/, "").replace(/^MTA_/, "");
  return `${agencyId}_${shortName}`;
}

export async function fetchMtaJson<T extends JsonBody>(
  env: MtaEnv,
  url: URL,
  fixtureKey: string,
  loadFixture: (name: string) => Promise<T | null>,
): Promise<{ data: T; source: "live" | "fixture"; fetchedAt: string }> {
  const fetchedAt = new Date().toISOString();
  const apiKey = env.MTA_BUSTIME_API_KEY?.trim();

  if (!apiKey) {
    const fixtureName = fixtureFileName(fixtureKey);
    if (!fixtureName) {
      throw new Error(
        `No MTA_BUSTIME_API_KEY and no fixture for ${fixtureKey}. Set the secret or use a route/stop covered by test fixtures.`,
      );
    }
    const data = await loadFixture(fixtureName);
    if (!data) throw new Error(`Fixture ${fixtureName} failed to load`);
    return { data, source: "fixture", fetchedAt };
  }

  url.searchParams.set("key", apiKey);
  const fetchUrl = maybeRewriteUpstreamUrl(url, env);
  const isOperatorVehicle =
    fetchUrl.searchParams.has("OperatorRef") && !fetchUrl.searchParams.has("LineRef");
  const timeoutMs = isOperatorVehicle
    ? MTA_OPERATOR_VEHICLE_TIMEOUT_MS
    : MTA_UPSTREAM_TIMEOUT_MS;
  const response = await fetch(fetchUrl.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`MTA API ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as T;
  return { data, source: "live", fetchedAt };
}