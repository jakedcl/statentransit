import type { CommuteDirection } from "./favorites.ts";

/**
 * Staten Island bounding box (excludes Manhattan express pickup corridors).
 * Longitude east of ~-74.055 is Brooklyn/Manhattan, not Staten Island.
 */
export const STATEN_ISLAND_BOUNDS = {
  latMin: 40.498,
  latMax: 40.652,
  lonMin: -74.255,
  lonMax: -74.055,
} as const;

export function isOnStatenIsland(lat: number, lon: number): boolean {
  return (
    lat >= STATEN_ISLAND_BOUNDS.latMin &&
    lat <= STATEN_ISLAND_BOUNDS.latMax &&
    lon >= STATEN_ISLAND_BOUNDS.lonMin &&
    lon <= STATEN_ISLAND_BOUNDS.lonMax
  );
}

/** Manhattan's shoreline, roughly ([lon, lat]); close enough to tell it from Brooklyn, Queens and NJ. */
const MANHATTAN_OUTLINE: readonly (readonly [number, number])[] = [
  [-74.022, 40.698],
  [-74.013, 40.752],
  [-73.935, 40.882],
  [-73.905, 40.879],
  [-73.933, 40.835],
  [-73.927, 40.8],
  [-73.941, 40.775],
  [-73.97, 40.745],
  [-73.971, 40.712],
  [-74.0, 40.703],
  [-74.012, 40.698],
];

export function isInManhattan(lat: number, lon: number): boolean {
  let inside = false;
  MANHATTAN_OUTLINE.forEach(([x1, y1], i) => {
    const [x2, y2] = MANHATTAN_OUTLINE[(i + 1) % MANHATTAN_OUTLINE.length]!;
    if (y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
  });
  return inside;
}

export type NearMeDirectionHint = {
  kind: "switch_direction";
  message: string;
  suggestedDirection: CommuteDirection;
};

export function nearMeLocationHint(
  commute: CommuteDirection,
  userLat: number,
  userLon: number,
): NearMeDirectionHint | null {
  const userOnSI = isOnStatenIsland(userLat, userLon);
  if (commute === "from_city" && userOnSI) {
    return {
      kind: "switch_direction",
      message:
        "You're already on Staten Island. Nearby pickups toward Manhattan are under To the city.",
      suggestedDirection: "to_city",
    };
  }
  if (commute === "to_city" && !userOnSI) {
    return {
      kind: "switch_direction",
      message:
        "You're off Staten Island. Switch to From the city for Manhattan pickup stops.",
      suggestedDirection: "from_city",
    };
  }
  return null;
}

/** Whether a stop may appear in Near me for this commute leg. */
export function stopEligibleForNearMe(
  commute: CommuteDirection,
  stopLat: number,
  stopLon: number,
): boolean {
  const onSI = isOnStatenIsland(stopLat, stopLon);
  if (commute === "to_city") return onSI;
  return !onSI;
}