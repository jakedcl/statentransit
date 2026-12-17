import { DOWNTOWN_HUB } from "@config/downtown-hub.data";
import { isInSimServiceArea } from "@config/sim-service-area";
import type { SceneState } from "../shell/scene";
import { saveHubUserLocation, saveCustomUserLocation } from "./user-location";

/** Central Staten Island for exploring the network when GPS is far away. */
export const STATEN_ISLAND_EXPLORE_POINT = { lat: 40.579, lon: -74.15 } as const;
export const STATEN_ISLAND_EXPLORE_LABEL = "Staten Island";

export function isUsableNearbyCoords(lat: number, lon: number): boolean {
  return isInSimServiceArea(lat, lon);
}

/** Downtown hub as the default Nearby view when live GPS is outside the SIM corridor. */
export function applyOutOfAreaGpsFallback(
  setScene: (patch: Partial<SceneState>) => void,
): void {
  const { lat, lon } = DOWNTOWN_HUB;
  saveHubUserLocation(lat, lon);
  setScene({
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: true,
    gpsOutsideServiceArea: true,
    locationPick: null,
    deviceGps: null,
    focus: { lat, lon, zoom: 15 },
  });
}

export function applyStatenIslandExploreLocation(
  setScene: (patch: Partial<SceneState>) => void,
): void {
  const { lat, lon } = STATEN_ISLAND_EXPLORE_POINT;
  saveCustomUserLocation(lat, lon, STATEN_ISLAND_EXPLORE_LABEL);
  setScene({
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: false,
    gpsOutsideServiceArea: false,
    locationPick: null,
    focus: { lat, lon, zoom: 13 },
  });
}