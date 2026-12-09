import { isOnStatenIsland } from "./borough.ts";
import type { CommuteDirection } from "./favorites.ts";

/** Default commute toggle from a known GPS fix. */
export function commuteDirectionForLocation(
  lat: number,
  lon: number,
): CommuteDirection {
  return isOnStatenIsland(lat, lon) ? "to_city" : "from_city";
}

export type DirectionToggleMismatch = {
  message: string;
  suggestedDirection: CommuteDirection;
};

/** When the toggle does not match where the user is (location required). */
export function directionToggleMismatch(
  direction: CommuteDirection,
  lat: number,
  lon: number,
): DirectionToggleMismatch | null {
  const onSI = isOnStatenIsland(lat, lon);
  if (!onSI && direction === "to_city") {
    return {
      message: "You're in the city, but “To the city” is on",
      suggestedDirection: "from_city",
    };
  }
  if (onSI && direction === "from_city") {
    return {
      message: "You're on Staten Island, but “From the city” is on",
      suggestedDirection: "to_city",
    };
  }
  return null;
}