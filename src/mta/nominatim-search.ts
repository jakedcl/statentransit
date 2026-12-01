import type { GeocodeFeature } from "./geosearch";

const NOMINATIM_USER_AGENT =
  "StatenTransit/1.0 (https://statentransit.dcldev.com)";

type NominatimRow = {
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
};

export async function fetchNominatimSearch(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeFeature[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query.trim());
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "8");
  url.searchParams.set("countrycodes", "us");
  url.searchParams.set("viewbox", "-74.35,40.47,-73.75,40.92");
  url.searchParams.set("bounded", "1");

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json", "User-Agent": NOMINATIM_USER_AGENT },
    signal,
  });
  if (!res.ok) throw new Error(`nominatim_${res.status}`);
  const rows = (await res.json()) as NominatimRow[];
  const out: GeocodeFeature[] = [];
  for (const row of rows) {
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const label = row.display_name ?? row.name ?? `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    out.push({ label, lat, lon, source: "nominatim" });
  }
  return out;
}