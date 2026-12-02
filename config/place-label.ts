import { isOnStatenIsland } from "./borough";

/** Rough Manhattan core (for borough fallback). */
export function isInManhattan(lat: number, lon: number): boolean {
  return lat >= 40.701 && lat <= 40.882 && lon >= -74.019 && lon <= -73.907;
}

/** Rough Brooklyn (SIM Gowanus / BQE corridor). */
export function isInBrooklyn(lat: number, lon: number): boolean {
  return (
    lat >= 40.57 &&
    lat <= 40.74 &&
    lon >= -74.042 &&
    lon <= -73.833 &&
    !isOnStatenIsland(lat, lon)
  );
}

export function boroughAreaName(lat: number, lon: number): string {
  if (isOnStatenIsland(lat, lon)) return "Staten Island";
  if (isInManhattan(lat, lon)) return "Manhattan";
  if (isInBrooklyn(lat, lon)) return "Brooklyn";
  return "New York City";
}

type Neighborhood = { name: string; lat: number; lon: number; radiusM: number };

/** Approximate Staten Island neighborhood names for friendly labels. */
const MANHATTAN_NEIGHBORHOODS: Neighborhood[] = [
  { name: "Flatiron District", lat: 40.741, lon: -73.989, radiusM: 900 },
  { name: "Midtown", lat: 40.754, lon: -73.977, radiusM: 1400 },
  { name: "Financial District", lat: 40.707, lon: -74.011, radiusM: 1200 },
];

function manhattanNeighborhood(lat: number, lon: number): string | null {
  if (!isInManhattan(lat, lon)) return null;
  let best: { name: string; dist: number } | null = null;
  for (const hood of MANHATTAN_NEIGHBORHOODS) {
    const dist = haversineMeters(lat, lon, hood.lat, hood.lon);
    if (dist > hood.radiusM) continue;
    if (!best || dist < best.dist) best = { name: hood.name, dist };
  }
  return best?.name ?? null;
}

const SI_NEIGHBORHOODS: Neighborhood[] = [
  { name: "St. George", lat: 40.643, lon: -74.075, radiusM: 2200 },
  { name: "Stapleton", lat: 40.627, lon: -74.078, radiusM: 1800 },
  { name: "Port Richmond", lat: 40.634, lon: -74.136, radiusM: 2200 },
  { name: "New Dorp", lat: 40.578, lon: -74.118, radiusM: 2500 },
  { name: "Tottenville", lat: 40.508, lon: -74.252, radiusM: 3500 },
  { name: "Eltingville", lat: 40.544, lon: -74.166, radiusM: 2500 },
  { name: "Great Kills", lat: 40.551, lon: -74.131, radiusM: 2200 },
  { name: "Oakwood", lat: 40.562, lon: -74.108, radiusM: 2000 },
  { name: "Westerleigh", lat: 40.618, lon: -74.129, radiusM: 1500 },
  { name: "West Brighton", lat: 40.637, lon: -74.109, radiusM: 1800 },
];

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function statenIslandNeighborhood(lat: number, lon: number): string | null {
  let best: { name: string; dist: number } | null = null;
  for (const hood of SI_NEIGHBORHOODS) {
    const dist = haversineMeters(lat, lon, hood.lat, hood.lon);
    if (dist > hood.radiusM) continue;
    if (!best || dist < best.dist) best = { name: hood.name, dist };
  }
  return best?.name ?? null;
}

/** First cross-street segment from an MTA stop name (quoted/raw). */
export function primaryStreetFromStopName(stopName: string | null | undefined): string {
  if (!stopName?.trim()) return "";
  const cleaned = stopName.trim().replace(/^["']+|["']+$/g, "").replace(/["']/g, "");
  const first = cleaned.split("/")[0]?.trim() ?? "";
  return titleCaseStreetFragment(first);
}

function titleCaseStreetFragment(raw: string): string {
  const abbrevs: Record<string, string> = {
    av: "Av",
    ave: "Av",
    st: "St",
    blvd: "Blvd",
    rd: "Rd",
    dr: "Dr",
    ln: "Ln",
    pl: "Pl",
    ct: "Ct",
    sq: "Sq",
    expy: "Expy",
    pkwy: "Pkwy",
  };
  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const low = word.toLowerCase();
      if (abbrevs[low]) return abbrevs[low];
      if (/^\d+$/.test(word)) return word;
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(" ");
}

export type NearMePlaceInput = {
  lat: number;
  lon: number;
  nearestStopName?: string | null;
};

/** Human label for the Near me section (local / GTFS-based). */
export function formatNearMePlaceLabel(input: NearMePlaceInput): string {
  const borough = boroughAreaName(input.lat, input.lon);
  if (borough === "Staten Island") {
    const hood = statenIslandNeighborhood(input.lat, input.lon);
    if (hood) return `${hood}, Staten Island`;
  }
  if (borough === "Manhattan") {
    const hood = manhattanNeighborhood(input.lat, input.lon);
    if (hood) return `${hood}, Manhattan`;
  }
  const street = primaryStreetFromStopName(input.nearestStopName);
  if (street) return `${street}, ${borough}`;
  return borough;
}