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