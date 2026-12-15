import { useEffect, useMemo, useRef } from "preact/hooks";
import { legendRouteOrder } from "@config/route-palette";
import { LineChip } from "../components/LinePicker";
import { routeDisplayContext } from "../lib/route-line-display";
import { useLineFilter } from "../lib/line-filter";
import { persistShowInactiveLines } from "@config/map-layer-prefs";
import { sortRoutesFavoritesFirst, useRouteFavorites } from "../lib/favorites";
import {
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useTravelDirectionFilter } from "../lib/travel-direction-layer";
import { useScene } from "../shell/scene";
import { IconClose } from "../shell/shell-icons";

const TRAVEL_DIRECTION_FILTERS: TravelDirectionFilter[] = [
  "all",
  "to_manhattan",
  "to_staten_island",
];

export const LAYERS_PANEL_ID = "layers-panel";
export const LAYERS_TOGGLE_ID = "layers-toggle";
const LINES_LEGEND_ID = "layers-lines-legend";

/** "All lines", "SIM1 only", "3 lines": what the legend badge says. */
export function lineFilterSummary(filter: readonly string[]): string {
  if (filter.length === 0) return "All lines";
  if (filter.length === 1) return `${filter[0]} only`;
  return `${filter.length} lines`;
}

/**
 * Map layers: a compact card floating over the map (not a route). It only edits the
 * scene (bus visibility, direction, line filter), so it never navigates and closing it
 * leaves the current view exactly as it was. Each SIM line chip toggles the shared line
 * filter in place (no second picker).
 */
export function LayersPanel() {
  const {
    layersOpen,
    setLayersOpen,
    networkRoutes,
    activeRoutes,
    showBuses,
    showInactiveLines,
    showFavoritesOnly,
    setScene,
  } = useScene();
  const { filter: travelDirectionFilter, set: setTravelDirectionFilter } =
    useTravelDirectionFilter();
  const { favoriteSet, toggle: toggleFavorite } = useRouteFavorites();
  const { filter, active: filterActive, toggle, clear: clearFilter } = useLineFilter();
  const panelRef = useRef<HTMLElement>(null);
  const picked = useMemo(() => new Set(filter), [filter]);

  useEffect(() => {
    if (!layersOpen) return;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setLayersOpen(false);
      document.getElementById(LAYERS_TOGGLE_ID)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [layersOpen, setLayersOpen]);

  const routes = useMemo(
    () => sortRoutesFavoritesFirst(legendRouteOrder(networkRoutes), favoriteSet),
    [networkRoutes, favoriteSet],
  );
  const lineDisplay = routeDisplayContext(
    activeRoutes,
    showInactiveLines,
    showFavoritesOnly,
    favoriteSet,
  );

  if (!layersOpen) return null;

  return (
    <section
      id={LAYERS_PANEL_ID}
      ref={panelRef}
      class="layers-panel"
      role="group"
      aria-label="Map layers"
      tabIndex={-1}
    >
      <div class="layers-panel__head">
        <h2 class="layers-panel__title">Map layers</h2>
        <button
          type="button"
          class="icon-btn layers-panel__close"
          aria-label="Close layers"
          onClick={() => {
            setLayersOpen(false);
            document.getElementById(LAYERS_TOGGLE_ID)?.focus();
          }}
        >
          <IconClose />
        </button>
      </div>

      <button
        type="button"
        class="layers-switch"
        role="switch"
        aria-checked={showBuses}
        onClick={() => setScene({ showBuses: !showBuses })}
      >
        <span>Show Live Buses</span>
        <span class="layers-switch__track" aria-hidden="true">
          <span class="layers-switch__thumb" />
        </span>
      </button>

      <div
        class="layers-direction"
        role="group"
        aria-label="Travel direction"
      >
        {TRAVEL_DIRECTION_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            class={`layers-direction__pill${
              travelDirectionFilter === filter
                ? " layers-direction__pill--active"
                : ""
            }`}
            aria-pressed={travelDirectionFilter === filter}
            onClick={() => setTravelDirectionFilter(filter)}
          >
            {travelDirectionFilterLabel(filter)}
          </button>
        ))}
        <button
          type="button"
          class={`layers-direction__pill layers-direction__pill--toggle${
            showInactiveLines
              ? " layers-direction__pill--active"
              : " layers-direction__pill--inactive-off"
          }`}
          aria-pressed={showInactiveLines}
          aria-label="Inactive lines"
          title={
            showInactiveLines
              ? "Idle lines show their own faded route colors"
              : "Idle lines are grey on the map; turn on to show faded route colors"
          }
          onClick={() => {
            const next = !showInactiveLines;
            persistShowInactiveLines(next);
            setScene({ showInactiveLines: next });
          }}
        >
          Inactive lines
        </button>
      </div>

      <div class="layers-panel__lines">
        <div class="layers-panel__subhead">
          <h3 class="layers-panel__label" id={`${LINES_LEGEND_ID}-label`}>
            SIM lines
          </h3>
          {filterActive ? (
            <button type="button" class="layers-panel__clear" onClick={clearFilter}>
              Show all lines
            </button>
          ) : null}
        </div>
        {routes.length ? (
          <div
            id={LINES_LEGEND_ID}
            class="layers-panel__routes"
            role="group"
            aria-labelledby={`${LINES_LEGEND_ID}-label`}
            aria-label={`SIM lines, ${lineFilterSummary(filter).toLowerCase()} shown`}
          >
            {routes.map((route) => (
              <LineChip
                key={route}
                route={route}
                selected={picked.has(route)}
                dimmed={filterActive && !picked.has(route)}
                display={lineDisplay}
                starred={favoriteSet.has(route)}
                label={route}
                onSelect={toggle}
                onLongPress={toggleFavorite}
              />
            ))}
          </div>
        ) : (
          <p class="layers-panel__hint">Loading lines…</p>
        )}
      </div>
    </section>
  );
}