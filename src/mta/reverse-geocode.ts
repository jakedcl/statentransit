import {
  maybeRewriteUpstreamUrl,
  type UpstreamMockEnv,
} from "../upstream/mock-origin";

const NOMINATIM_ORIGIN = "https://nominatim.openstreetmap.org";
const NOMINATIM_USER_AGENT = "SimBus/1.0 (https://simbus.app)";
/** OSM usage policy: at most one request per second per app (best-effort per isolate). */
const NOMINATIM_MIN_INTERVAL_MS = 1100;
let nominatimNextSlotMs = 0;

type NominatimAddress = {
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  road?: string;
  pedestrian?: string;
  city_district?: string;
  borough?: string;
  county?: string;
};

type NominatimReverse = {
  address?: NominatimAddress;
  display_name?: string;
};

function isAdministrativeMicroarea(place: string): boolean {
  return /community board|manhattan\s+community|cb\s*\d/i.test(place);
}

export function formatNominatimLabel(body: NominatimReverse): string | null {
  const a = body.address;
  if (!a) return null;
  const district =
    a.city_district && !isAdministrativeMicroarea(a.city_district)
      ? a.city_district
      : undefined;
  const place =
    a.neighbourhood ??
    a.suburb ??
    a.quarter ??
    a.pedestrian ??
    a.road ??
    district;
  if (!place) return null;
  const borough =
    a.borough ??
    (a.county?.includes("Richmond") ? "Staten Island" : undefined) ??
    a.county;
  if (borough && !place.toLowerCase().includes(borough.toLowerCase())) {
    return `${place}, ${borough}`;
  }
  return place;
}

async function waitNominatimSlot(): Promise<void> {
  const now = Date.now();
  const wait = nominatimNextSlotMs - now;
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  nominatimNextSlotMs = Math.max(nominatimNextSlotMs, Date.now()) + NOMINATIM_MIN_INTERVAL_MS;
}

export async function fetchNominatimPlaceLabel(
  lat: number,
  lon: number,
  signal?: AbortSignal,
  env: UpstreamMockEnv = {},
): Promise<string | null> {
  await waitNominatimSlot();
  const url = new URL(`${NOMINATIM_ORIGIN}/reverse`);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("zoom", "15");
  url.searchParams.set("addressdetails", "1");

  const fetchUrl = maybeRewriteUpstreamUrl(url, env);
  const res = await fetch(fetchUrl.toString(), {
    headers: {
      Accept: "application/json",
      "User-Agent": NOMINATIM_USER_AGENT,
    },
    signal,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as NominatimReverse;
  return formatNominatimLabel(data);
}

export function placeLabelCacheKey(lat: number, lon: number): string {
  const r = (n: number) => n.toFixed(4);
  return `https://statentransit.internal/place-label/${r(lat)}/${r(lon)}`;
}