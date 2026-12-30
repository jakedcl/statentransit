import {
  STATEN_ISLAND_GEOCODE_FOCUS,
  type GeocodeFocus,
} from "../../config/planner-suggestions.ts";
import {
  maybeRewriteUpstreamUrl,
  type UpstreamMockEnv,
} from "../upstream/mock-origin";

const GEOSEARCH_ORIGIN = "https://geosearch.planninglabs.nyc";
const GEOSEARCH_AUTOCOMPLETE = `${GEOSEARCH_ORIGIN}/v2/autocomplete`;
const USER_AGENT = "SimBus/1.0 (https://simbus.app)";

/** Default focus near NYC–Staten Island corridor for ranking autocomplete. */
const DEFAULT_FOCUS = STATEN_ISLAND_GEOCODE_FOCUS;

export type GeocodeFeature = {
  label: string;
  lat: number;
  lon: number;
  layer?: string;
  /** Street address of a named place, shown under its name. */
  address?: string;
  source?: "geosearch" | "places";
};

type PeliasFeature = {
  properties?: {
    label?: string;
    layer?: string;
    name?: string;
  };
  geometry?: { coordinates?: [number, number] };
};

type PeliasSearch = {
  features?: PeliasFeature[];
};

export function geocodeCacheKey(
  query: string,
  focus?: { lat: number; lon: number },
): string {
  const norm = query.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);
  const focusPart =
    focus && Number.isFinite(focus.lat) && Number.isFinite(focus.lon)
      ? `@${focus.lat.toFixed(3)},${focus.lon.toFixed(3)}`
      : "";
  return `https://statentransit.internal/geocode/v4/${encodeURIComponent(norm)}${focusPart}`;
}

export function parsePeliasFeatures(data: PeliasSearch): GeocodeFeature[] {
  const out: GeocodeFeature[] = [];
  for (const f of data.features ?? []) {
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const label =
      f.properties?.label ??
      f.properties?.name ??
      `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    out.push({
      label,
      lat,
      lon,
      layer: f.properties?.layer,
      source: "geosearch",
    });
  }
  return out;
}

export async function fetchGeosearch(
  query: string,
  focus: GeocodeFocus = DEFAULT_FOCUS,
  signal?: AbortSignal,
  env: UpstreamMockEnv = {},
): Promise<GeocodeFeature[]> {
  const url = new URL(GEOSEARCH_AUTOCOMPLETE);
  url.searchParams.set("text", query.trim());
  url.searchParams.set("size", "8");
  url.searchParams.set("focus.point.lat", String(focus.lat));
  url.searchParams.set("focus.point.lon", String(focus.lon));

  const fetchUrl = maybeRewriteUpstreamUrl(url, env);
  const res = await fetch(fetchUrl.toString(), {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal,
  });
  if (!res.ok) {
    throw new Error(`geosearch_${res.status}`);
  }
  const data = (await res.json()) as PeliasSearch;
  return parsePeliasFeatures(data);
}