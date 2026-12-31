import { DOWNTOWN_HUB } from "@config/downtown-hub.data";
import type { SceneState } from "../shell/scene";
import { titleCaseMtaLabel } from "./mta-label";
import { saveHubUserLocation } from "./user-location";

export { DOWNTOWN_HUB };

export const DOWNTOWN_HUB_LABEL = "Downtown Manhattan";

/** "Broadway/Barclay St": the closest Staten Island-bound stop, for labels. */
export const DOWNTOWN_HUB_NEAR_STOP = titleCaseMtaLabel(DOWNTOWN_HUB.nearStopName);

/** One tap: make the Downtown hub the app's location (Nearby + map), until GPS or a pin replaces it. */
export function applyDowntownHubLocation(
  setScene: (patch: Partial<SceneState>) => void,
  options?: { outsideServiceArea?: boolean; keepView?: boolean },
): void {
  const { lat, lon } = DOWNTOWN_HUB;
  const outsideServiceArea = options?.outsideServiceArea ?? false;
  saveHubUserLocation(lat, lon, { outsideServiceArea });
  setScene({
    userLocation: { lat, lon },
    userLocationIsCustom: true,
    userLocationAtHub: true,
    gpsOutsideServiceArea: outsideServiceArea,
    locationPick: null,
    ...(options?.keepView ? {} : { focus: { lat, lon, zoom: 15 } }),
  });
}
