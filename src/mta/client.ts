import { fixtureFileName } from "./fixtures";

export type MtaEnv = {
  MTA_BUSTIME_API_KEY?: string;
  /** Set to "lines" to fetch each SIM line in parallel. Needs a Workers plan whose subrequest limit covers ~35 calls (Free allows 50 including cache calls, which was not enough). */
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
  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`MTA API ${response.status}: ${await response.text()}`);
  }

  const data = (await response.json()) as T;
  return { data, source: "live", fetchedAt };
}