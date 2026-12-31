import { travelDirectionFilterLabel } from "@config/travel-direction-filter";
import { useRoute } from "wouter";
import {
  mapDirectionFilter,
  nextMapDirection,
  useTravelDirectionFilter,
} from "../lib/travel-direction-layer";
import { nudge } from "../lib/motion";
import { useScene } from "./scene";

export const MAP_FILTER_BAR_ID = "map-filter-bar";

/**
 * The two islands at one scale, north up: the main outlines in `lib/focus-land.ts` simplified
 * for icon size (that file is too big to load with the shell).
 */
const STATEN_ISLAND_PATH =
  "M1.1 18.6L2.4 17.1L1.9 13.9L3.6 12.6L5.1 12.3L6.5 7.5L6.2 3.4L7.6 1.7L10.3 1.6L10 2.2L10.7 2.5L17.2 1L18.5 1.6L18.5 4.1L20.4 7.2L12.7 15.8L12.1 16L11.9 15.4L13.1 14.5L12.6 13.9L11.9 15.1L6.8 18.5L5.6 18.3L4.7 19.3L1.9 20.2Z";
const MANHATTAN_PATH =
  "M1.1 22.4L2.2 16L7.4 6.8L9.5 1.4L10.8 1.6L11.2 1L11.8 1.3L9.2 6.6L9.2 9.7L11.1 11.7L9.7 13.4L8.9 12.9L9.7 11.3L8.4 13L8.4 14.1L5.7 18.1L5.1 22.1L3.1 22.4L1.7 23.5Z";

/**
 * Which way the buses are going: the one filter most riders want, so it stays on the map.
 * Staten Island, an arrow, Manhattan; the island buses head to is filled in. Each tap steps
 * both ways -> to Manhattan -> to Staten Island. Hidden while a planned trip is on the map.
 */
export function MapFilterBar() {
  const { set } = useTravelDirectionFilter();
  const scene = useScene();
  const [onRoutePage] = useRoute("/route/:id");
  const current = mapDirectionFilter(scene);
  const next = nextMapDirection(current);
  // A page with its own direction keeps the change to itself; elsewhere it is the app-wide filter.
  const forThisPage = onRoutePage || scene.pageDirection !== null;
  return (
    <nav
      id={MAP_FILTER_BAR_ID}
      class="map-filter-bar"
      aria-label="Map filters"
      data-testid="map-filter-bar"
      hidden={scene.trip !== null}
    >
      <button
        type="button"
        class="direction-pill"
        data-direction={current}
        aria-label={`Travel direction: ${travelDirectionFilterLabel(current)}`}
        title={`Switch to: ${travelDirectionFilterLabel(next)}`}
        onClick={(e) => {
          nudge(
            e.currentTarget.querySelector(".direction-pill__arrow"),
            next === "to_manhattan" ? 7 : next === "to_staten_island" ? -7 : 0,
          );
          if (forThisPage) scene.setScene({ pageDirection: next });
          else set(next);
        }}
      >
        <svg class="direction-pill__si" viewBox="0 0 21.4 21.2" aria-hidden="true">
          <path d={STATEN_ISLAND_PATH} />
        </svg>
        <svg class="direction-pill__arrow" viewBox="0 0 20 12" aria-hidden="true">
          <path d="M2.5 6h15" />
          <path class="direction-pill__head-si" d="M6.5 2l-4 4 4 4" />
          <path class="direction-pill__head-manhattan" d="M13.5 2l4 4-4 4" />
        </svg>
        <svg class="direction-pill__manhattan" viewBox="0 0 12.8 24.5" aria-hidden="true">
          <path d={MANHATTAN_PATH} />
        </svg>
      </button>
    </nav>
  );
}
