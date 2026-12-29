import { travelDirectionFilterLabel } from "@config/travel-direction-filter";
import { MAP_DIRECTION_FILTERS, useTravelDirectionFilter } from "../lib/travel-direction-layer";

export const MAP_FILTER_BAR_ID = "map-filter-bar";

/** Which way the buses are going: the one filter most riders want, so it stays on the map. */
export function MapFilterBar() {
  const { filter: current, set } = useTravelDirectionFilter();
  return (
    <nav
      id={MAP_FILTER_BAR_ID}
      class="map-filter-bar"
      aria-label="Map filters"
      data-testid="map-filter-bar"
    >
      <div class="map-filter-bar__panel" role="group" aria-label="Travel direction">
        {MAP_DIRECTION_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            class={`map-filter-pill${current === filter ? " map-filter-pill--active" : ""}`}
            aria-pressed={current === filter}
            onClick={() => set(filter)}
          >
            {travelDirectionFilterLabel(filter)}
          </button>
        ))}
      </div>
    </nav>
  );
}
