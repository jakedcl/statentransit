import { travelDirectionFilterLabel } from "@config/travel-direction-filter";
import { persistShowInactiveLines } from "@config/map-layer-prefs";
import {
  MAP_DIRECTION_PILL_FILTERS,
  useTravelDirectionFilter,
} from "../lib/travel-direction-layer";
import { useScene } from "./scene";
import { useSheet } from "./BottomSheet";

export const MAP_FILTER_BAR_ID = "map-filter-bar";

function MapFilterSwitch({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      class="map-filter-toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
    >
      <span class="map-filter-toggle__label">{label}</span>
      <span class="map-filter-toggle__track" aria-hidden="true">
        <span class="map-filter-toggle__thumb" />
      </span>
    </button>
  );
}

function DirectionPills({
  travelDirectionFilter,
  tapPill,
}: {
  travelDirectionFilter: ReturnType<typeof useTravelDirectionFilter>["filter"];
  tapPill: ReturnType<typeof useTravelDirectionFilter>["tapPill"];
}) {
  return (
    <>
      {MAP_DIRECTION_PILL_FILTERS.map((filter) => (
        <button
          key={filter}
          type="button"
          class={`map-filter-pill${
            travelDirectionFilter === filter ? " map-filter-pill--active" : ""
          }`}
          aria-pressed={travelDirectionFilter === filter}
          onClick={() => tapPill(filter)}
        >
          {travelDirectionFilterLabel(filter)}
        </button>
      ))}
    </>
  );
}

/**
 * Primary map filters live on the map chrome so the layers card can focus on SIM line chips.
 */
export function MapFilterBar() {
  const { showBuses, showInactiveLines, setScene } = useScene();
  const { filter: travelDirectionFilter, tapPill } = useTravelDirectionFilter();
  const { desktop, snap } = useSheet();

  if (!desktop && snap === "full") return null;

  const hideBuses = (
    <MapFilterSwitch
      label="Hide buses"
      checked={!showBuses}
      onToggle={() => setScene({ showBuses: !showBuses })}
    />
  );
  const showInactive = (
    <MapFilterSwitch
      label="Show inactive lines"
      checked={showInactiveLines}
      onToggle={() => {
        const next = !showInactiveLines;
        persistShowInactiveLines(next);
        setScene({ showInactiveLines: next });
      }}
    />
  );

  return (
    <nav
      id={MAP_FILTER_BAR_ID}
      class="map-filter-bar"
      aria-label="Map filters"
      data-testid="map-filter-bar"
    >
      {desktop ? (
        <div class="map-filter-bar__panel map-filter-bar__panel--single">
          {hideBuses}
          <div class="map-filter-bar__row map-filter-bar__row--directions" role="group" aria-label="Travel direction">
            <DirectionPills travelDirectionFilter={travelDirectionFilter} tapPill={tapPill} />
          </div>
          {showInactive}
        </div>
      ) : (
        <div class="map-filter-bar__panel">
          <div
            class="map-filter-bar__row map-filter-bar__row--directions"
            role="group"
            aria-label="Travel direction"
          >
            <DirectionPills travelDirectionFilter={travelDirectionFilter} tapPill={tapPill} />
          </div>
          <div class="map-filter-bar__row map-filter-bar__row--toggles">
            {hideBuses}
            {showInactive}
          </div>
        </div>
      )}
    </nav>
  );
}