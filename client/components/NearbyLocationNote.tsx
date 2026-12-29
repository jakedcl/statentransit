import type { CommuteDirection } from "@config/favorites";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { DOWNTOWN_HUB_LABEL } from "../lib/downtown-hub";
import {
  nearbyLocationNoteNearPlace,
  nearbyLocationNoteSubline,
  nearbyLocationNoteTitle,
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
  variant?: "custom" | "out-of-area";
  atHub: boolean;
  travelDirectionFilter: TravelDirectionFilter;
  commute: CommuteDirection | null;
  stops: NearbySimStop[];
  onUseMyLocation: () => void;
  locating: boolean;
  onSetCustomLocation?: () => void;
};

/** Where Nearby is looking, and the way back to live GPS. */
export function NearbyLocationNote({
  variant = "custom",
  atHub,
  travelDirectionFilter,
  commute,
  stops,
  onUseMyLocation,
  locating,
  onSetCustomLocation,
}: NearbyLocationNoteProps) {
  const { setScene } = useScene();
  const nearPlace = nearbyLocationNoteNearPlace(atHub, stops);
  const outOfArea = variant === "out-of-area";

  const title = nearbyLocationNoteTitle(atHub);
  const sub = nearbyLocationNoteSubline(atHub, travelDirectionFilter, commute);

  return (
    <div
      class={`hub-note${outOfArea ? " hub-note--out-of-area" : ""}`}
      data-testid="hub-note"
    >
      <p class="hub-note__text">
        <strong class="hub-note__headline">
          {outOfArea ? OUT_OF_SIM_SERVICE_AREA_HEADLINE : title}
        </strong>
        {outOfArea ? (
          <span class="hub-note__sub">
            {outOfAreaFallbackSubline(atHub)}
            {nearPlace ? (
              <>
                {" · near "}
                <span class="hub-note__near-place">{nearPlace}</span>
              </>
            ) : null}
            {atHub ? " · To Staten Island · soonest first" : null}
          </span>
        ) : (
          <span class="hub-note__sub">
            {nearPlace ? (
              <>
                {"Near "}
                <span class="hub-note__near-place">{nearPlace}</span>
              </>
            ) : null}
            {nearPlace && sub ? " · " : null}
            {sub}
          </span>
        )}
      </p>
      <div
        class={`hub-note__actions${outOfArea ? " hub-note__actions--multi" : " hub-note__actions--single"}`}
      >
        <button
          type="button"
          class="hub-note__action"
          onClick={onUseMyLocation}
          disabled={locating}
        >
          {locating ? "Locating…" : "Use my location"}
        </button>
        {outOfArea ? (
          <>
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
          </>
        ) : null}
      </div>
    </div>
  );
}