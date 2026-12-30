import { DOWNTOWN_HUB_LABEL } from "../lib/downtown-hub";
import {
  nearbyLocationNoteNearPlace,
  OUT_OF_SIM_SERVICE_AREA_HEADLINE,
  outOfAreaFallbackSubline,
} from "../lib/nearby-location-note";
import {
  applyOutOfAreaGpsFallback,
  applyStatenIslandExploreLocation,
  STATEN_ISLAND_EXPLORE_LABEL,
} from "../lib/service-area-fallback";
import type { NearbySimStop } from "../lib/types";
import { useScene } from "../shell/scene";

export type NearbyLocationNoteProps = {
  atHub: boolean;
  stops: NearbySimStop[];
  onUseMyLocation: () => void;
  locating: boolean;
  onSetCustomLocation: () => void;
};

/** Full-width note when live GPS is outside the SIM service area (fallback stops shown). */
export function NearbyLocationNote({
  atHub,
  stops,
  onUseMyLocation,
  locating,
  onSetCustomLocation,
}: NearbyLocationNoteProps) {
  const { setScene } = useScene();
  const nearPlace = nearbyLocationNoteNearPlace(atHub, stops);

  return (
    <div class="hub-note hub-note--out-of-area" data-testid="hub-note">
      <p class="hub-note__text">
        <strong class="hub-note__headline">{OUT_OF_SIM_SERVICE_AREA_HEADLINE}</strong>
        <span class="hub-note__sub">
          {outOfAreaFallbackSubline(atHub)}
          {nearPlace ? (
            <>
              {" · near "}
              <span class="hub-note__near-place">{nearPlace}</span>
            </>
          ) : null}
          {atHub ? " · soonest first" : null}
        </span>
      </p>
      <div class="hub-note__actions hub-note__actions--multi">
        <button
          type="button"
          class="hub-note__action"
          onClick={onUseMyLocation}
          disabled={locating}
        >
          {locating ? "Locating…" : "Use my location"}
        </button>
        <button
          type="button"
          class="hub-note__action hub-note__action--secondary"
          onClick={onSetCustomLocation}
        >
          Pick another spot
        </button>
        <button
          type="button"
          class="hub-note__action hub-note__action--secondary"
          onClick={() =>
            atHub
              ? applyStatenIslandExploreLocation(setScene)
              : applyOutOfAreaGpsFallback(setScene)
          }
        >
          {atHub ? STATEN_ISLAND_EXPLORE_LABEL : DOWNTOWN_HUB_LABEL}
        </button>
      </div>
    </div>
  );
}