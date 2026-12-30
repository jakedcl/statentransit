import { isInManhattan, isOnStatenIsland } from "./borough.ts";
import type { CommuteDirection } from "./favorites.ts";
import type { TravelDirectionFilter } from "./travel-direction-filter.ts";

/** Default commute toggle from a known GPS fix. */
export function commuteDirectionForLocation(
  lat: number,
  lon: number,
): CommuteDirection {
  return isOnStatenIsland(lat, lon) ? "to_city" : "from_city";
}

export type DirectionByLocation = {
  travelDirectionFilter: TravelDirectionFilter;
  /** Which way the last island the rider was on points; `null` until they are on one. */
  locationDirection: Exclude<TravelDirectionFilter, "all"> | null;
};

/**
 * The direction filter starts on the way out of where the rider is: Staten Island points to
 * Manhattan, Manhattan points back. It moves again only when they cross over, so a direction
 * they tapped stays put until then (or was tapped before the first location came in). Places in
 * between, like a bus crossing Brooklyn or New Jersey, change nothing.
 */
export function followLocation(
  current: DirectionByLocation,
  location: { lat: number; lon: number } | null,
): DirectionByLocation {
  if (!location) return current;
  const { lat, lon } = location;
  const locationDirection = isOnStatenIsland(lat, lon)
    ? "to_manhattan"
    : isInManhattan(lat, lon)
      ? "to_staten_island"
      : null;
  if (!locationDirection || locationDirection === current.locationDirection) return current;
  const pickedFirst =
    current.locationDirection === null && current.travelDirectionFilter !== "all";
  return {
    locationDirection,
    travelDirectionFilter: pickedFirst ? current.travelDirectionFilter : locationDirection,
  };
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