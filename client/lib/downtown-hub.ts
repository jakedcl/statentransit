import { DOWNTOWN_HUB } from "@config/downtown-hub.data";
import type { SceneState } from "../shell/scene";
import { titleCaseMtaLabel } from "./mta-label";
import { saveHubUserLocation } from "./user-location";

export { DOWNTOWN_HUB };

export const DOWNTOWN_HUB_LABEL = "Downtown hub";

/** "Broadway/Barclay St": the closest Staten Island-bound stop, for labels. */
export const DOWNTOWN_HUB_NEAR_STOP = titleCaseMtaLabel(DOWNTOWN_HUB.nearStopName);

/** One tap: make the Downtown hub the app's location (Nearby + map), until GPS or a pin replaces it. */
export function applyDowntownHubLocation(setScene: (patch: Partial<SceneState>) => void): void {
  const { lat, lon } = DOWNTOWN_HUB;
  saveHubUserLocation(lat, lon);
  setScene({
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: true,
    gpsOutsideServiceArea: false,
    locationPick: null,
    focus: { lat, lon, zoom: 15 },
  });
}
