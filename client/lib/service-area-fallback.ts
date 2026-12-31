import type { SceneState } from "../shell/scene";
import { applyDowntownHubLocation } from "./downtown-hub";
import { readUserLocation, saveCustomUserLocation, storedOutsideServiceArea } from "./user-location";

/** Central Staten Island for exploring the network when GPS is far away. */
export const STATEN_ISLAND_EXPLORE_POINT = { lat: 40.579, lon: -74.15 } as const;
export const STATEN_ISLAND_EXPLORE_LABEL = "Staten Island";

/** Downtown hub as the default Nearby view when live GPS is outside the SIM corridor. */
export function applyOutOfAreaGpsFallback(
  setScene: (patch: Partial<SceneState>) => void,
  options?: { keepView?: boolean },
): void {
  applyDowntownHubLocation(setScene, { outsideServiceArea: true, ...options });
  setScene({ deviceGps: null });
}

export function applyStatenIslandExploreLocation(
  setScene: (patch: Partial<SceneState>) => void,
): void {
  const { lat, lon } = STATEN_ISLAND_EXPLORE_POINT;
  const outside = storedOutsideServiceArea(readUserLocation());
  saveCustomUserLocation(lat, lon, STATEN_ISLAND_EXPLORE_LABEL, { outsideServiceArea: outside });
  setScene({
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: false,
    gpsOutsideServiceArea: outside,
    locationPick: null,
    focus: { lat, lon, zoom: 13 },
  });
}