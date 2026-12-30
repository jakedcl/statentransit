import type { NearbySimStop } from "../lib/types";
import {
  nearbyLocationHeaderAriaLabel,
  nearbyLocationHeaderLabel,
} from "../lib/nearby-location-note";
import { useScene } from "../shell/scene";

export type NearbyStopsLocationLabelProps = {
  atHub: boolean;
  stops: NearbySimStop[];
};

/** Compact location summary beside Refresh; opens the same menu as Location options. */
export function NearbyStopsLocationLabel({ atHub, stops }: NearbyStopsLocationLabelProps) {
  const { setScene } = useScene();
  const label = nearbyLocationHeaderLabel(atHub, stops);

  return (
    <button
      type="button"
      class="nearby-stops__location"
      data-testid="nearby-stops-location"
      aria-label={nearbyLocationHeaderAriaLabel(label)}
      onClick={() => setScene({ locateMenuOpenRequest: true })}
    >
      {label}
    </button>
  );
}