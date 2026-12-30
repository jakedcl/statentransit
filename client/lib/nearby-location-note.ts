import type { CommuteDirection } from "@config/favorites";
import {
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { commuteDirectionLabel } from "@config/arrivals";
import type { NearbySimStop } from "./types";
import { formatMtaDisplayName } from "./format";
import { readUserLocation } from "./user-location";
import {
  DOWNTOWN_HUB_LABEL,
  DOWNTOWN_HUB_NEAR_STOP,
} from "./downtown-hub";
import { STATEN_ISLAND_EXPLORE_LABEL } from "./service-area-fallback";

export const CUSTOM_LOCATION_LABEL = "Picked spot";

export const OUT_OF_SIM_SERVICE_AREA_HEADLINE =
  "You're outside the area these buses serve.";

export function outOfAreaFallbackSubline(atHub: boolean): string {
  if (atHub) return `Showing ${DOWNTOWN_HUB_LABEL}`;
  return `Showing ${STATEN_ISLAND_EXPLORE_LABEL}`;
}

/** Title for the Nearby location banner (hub preset, custom pin label, or default). */
export function nearbyLocationNoteTitle(atHub: boolean): string {
  if (atHub) return DOWNTOWN_HUB_LABEL;
  const stored = readUserLocation();
  const label = stored?.label?.trim();
  return label || CUSTOM_LOCATION_LABEL;
}

/** Nearest stop name for the banner, when we have nearby results. */
export function nearestNearbyStopDisplayName(stops: NearbySimStop[]): string | null {
  if (!stops.length) return null;
  let nearest = stops[0];
  for (const stop of stops) {
    if (stop.distanceMeters < nearest.distanceMeters) nearest = stop;
  }
  return formatMtaDisplayName(nearest.name);
}

export function nearbyLocationNoteNearPlace(atHub: boolean, stops: NearbySimStop[]): string | null {
  if (atHub) return DOWNTOWN_HUB_NEAR_STOP;
  return nearestNearbyStopDisplayName(stops);
}

/** Secondary line under the title (direction context; hub adds soonest-first). */
export function nearbyLocationNoteSubline(
  atHub: boolean,
  travelDirectionFilter: TravelDirectionFilter,
  commute: CommuteDirection | null,
): string {
  if (atHub) return "To Staten Island · soonest first";
  if (travelDirectionFilter !== "all") {
    return travelDirectionFilterLabel(travelDirectionFilter);
  }
  if (commute) return commuteDirectionLabel(commute);
  return "Nearby SIM stops";
}

/** One-line label in the Nearby stops header (custom pin or Downtown hub). */
export function nearbyLocationHeaderLabel(atHub: boolean, stops: NearbySimStop[]): string {
  if (atHub) return DOWNTOWN_HUB_LABEL;
  const nearPlace = nearbyLocationNoteNearPlace(false, stops);
  if (nearPlace) return `Near ${nearPlace}`;
  return nearbyLocationNoteTitle(false);
}

export function nearbyLocationHeaderAriaLabel(shortLabel: string): string {
  return `Location: ${shortLabel}. Change location`;
}
