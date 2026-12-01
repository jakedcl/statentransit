const GEOSEARCH_BASE = "https://geosearch.planninglabs.nyc/v1";
const USER_AGENT = "StatenTransit/1.0 (https://statentransit.dcldev.com)";

export type GeocodeFeature = {
  label: string;
  lat: number;
  lon: number;
  layer?: string;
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

export function geocodeCacheKey(query: string): string {
  const norm = query.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);
  return `https://statentransit.internal/geocode/search/${encodeURIComponent(norm)}`;
}

export async function fetchGeosearch(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeFeature[]> {
  const url = new URL(`${GEOSEARCH_BASE}/search`);
  url.searchParams.set("text", query.trim());
  url.searchParams.set("size", "8");
  url.searchParams.set("boundary.rect.min_lon", "-74.35");
  url.searchParams.set("boundary.rect.min_lat", "40.47");
  url.searchParams.set("boundary.rect.max_lon", "-73.75");
  url.searchParams.set("boundary.rect.max_lat", "40.92");

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    signal,
  });
  if (!res.ok) {
    throw new Error(`geosearch_${res.status}`);
  }
  const data = (await res.json()) as PeliasSearch;
  const out: GeocodeFeature[] = [];
  for (const f of data.features ?? []) {
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const label =
      f.properties?.label ?? f.properties?.name ?? `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    out.push({ label, lat, lon, layer: f.properties?.layer });
  }
  return out;
}