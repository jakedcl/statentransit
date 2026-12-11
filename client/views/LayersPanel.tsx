import { useEffect, useMemo, useRef } from "preact/hooks";
import { legendRouteOrder } from "@config/route-palette";
import { lineFilterAllows } from "@config/line-filter";
import { LinePicker, LineSwatch } from "../components/LinePicker";
import { routeDisplayContext } from "../lib/route-line-display";
import { useLineFilter } from "../lib/line-filter";
import {
  persistShowFavoritesOnly,
  persistShowInactiveLines,
} from "@config/map-layer-prefs";
import { sortRoutesFavoritesFirst, useRouteFavorites } from "../lib/favorites";
import {
  persistTravelDirectionFilter,
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useScene } from "../shell/scene";
import { IconClose } from "../shell/shell-icons";

const TRAVEL_DIRECTION_FILTERS: TravelDirectionFilter[] = [
  "all",
  "to_manhattan",
  "to_staten_island",
];

export const LAYERS_PANEL_ID = "layers-panel";
export const LAYERS_TOGGLE_ID = "layers-toggle";
export const LINE_FILTER_PICKER_ID = "line-filter-picker";
const LINES_LEGEND_ID = "layers-lines-legend";

/** "All lines", "SIM1 only", "3 lines": what the legend button and badge say. */
export function lineFilterSummary(filter: readonly string[]): string {
  if (filter.length === 0) return "All lines";
  if (filter.length === 1) return `${filter[0]} only`;
  return `${filter.length} lines`;
}

/**
 * Map layers: a compact card floating over the map (not a route). It only edits the
 * scene (bus visibility, direction, line filter), so it never navigates and closing it
 * leaves the current view exactly as it was. Tapping the lines legend swaps the card
 * for the line filter picker (`LineFilterPicker`).
 */
export function LayersPanel() {
  const {
    layersOpen,
    linePickerOpen,
    setLayersOpen,
    networkRoutes,
    activeRoutes,
    showBuses,
    showInactiveLines,
    showFavoritesOnly,
    travelDirectionFilter,
    setTravelDirectionFilter,
    setScene,
  } = useScene();
  const { favorites, favoriteSet } = useRouteFavorites();
  const { filter, active: filterActive, clear: clearFilter } = useLineFilter();
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (showFavoritesOnly && favorites.length === 0) {
      persistShowFavoritesOnly(false);
      setScene({ showFavoritesOnly: false });
    }
  }, [favorites.length, showFavoritesOnly, setScene]);

  // Back from the line filter: focus returns to the legend that opened it.
  const pickerWasOpen = useRef(false);
  useEffect(() => {
    if (!layersOpen || linePickerOpen) {
      pickerWasOpen.current = layersOpen && linePickerOpen;
      return;
    }
    const legend = pickerWasOpen.current ? document.getElementById(LINES_LEGEND_ID) : null;
    pickerWasOpen.current = false;
    (legend ?? panelRef.current)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setLayersOpen(false);
      document.getElementById(LAYERS_TOGGLE_ID)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [layersOpen, linePickerOpen, setLayersOpen]);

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

  if (!layersOpen || linePickerOpen) return null;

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
        aria-label="Line filters"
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
            onClick={() => {
              persistTravelDirectionFilter(filter);
              setTravelDirectionFilter(filter);
            }}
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
        {favorites.length > 0 ? (
          <button
            type="button"
            class={`layers-direction__pill layers-direction__pill--toggle${
              showFavoritesOnly
                ? " layers-direction__pill--active"
                : " layers-direction__pill--inactive-off"
            }`}
            aria-pressed={showFavoritesOnly}
            aria-label="Favorites"
            title={
              showFavoritesOnly
                ? "Only favorite lines use route colors"
                : "Dim lines that are not in your favorites"
            }
            onClick={() => {
              const next = !showFavoritesOnly;
              persistShowFavoritesOnly(next);
              setScene({ showFavoritesOnly: next });
            }}
          >
            Favorites
          </button>
        ) : null}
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
          ) : (
            <span class="layers-panel__filter-cue" aria-hidden="true">
              Tap to filter ›
            </span>
          )}
        </div>
        {routes.length ? (
          <button
            type="button"
            id={LINES_LEGEND_ID}
            class={`layers-panel__routes layers-panel__legend${
              filterActive ? " layers-panel__legend--filtered" : ""
            }`}
            aria-label={`Filter lines, ${lineFilterSummary(filter).toLowerCase()} shown`}
            aria-haspopup="dialog"
            aria-controls={LINE_FILTER_PICKER_ID}
            onClick={() => setScene({ linePickerOpen: true })}
          >
            {routes.map((route) => (
              <LineSwatch
                key={route}
                route={route}
                dimmed={!lineFilterAllows(filter, route)}
                display={lineDisplay}
                starred={favoriteSet.has(route)}
              />
            ))}
          </button>
        ) : (
          <p class="layers-panel__hint">Loading lines…</p>
        )}
      </div>
    </section>
  );
}

/**
 * The Layers line filter: the shared `LinePicker` in multi-select mode, in the Layers
 * card's spot. Changes apply live (map + Nearby); Done or Escape returns to the Layers card.
 */
export function LineFilterPicker() {
  const {
    layersOpen,
    linePickerOpen,
    networkRoutes,
    activeRoutes,
    showInactiveLines,
    showFavoritesOnly,
    setScene,
  } = useScene();
  const { favoriteSet, toggle: toggleFavorite } = useRouteFavorites();
  const { filter, active, toggle, clear } = useLineFilter();
  const routes = useMemo(
    () => sortRoutesFavoritesFirst(legendRouteOrder(networkRoutes), favoriteSet),
    [networkRoutes, favoriteSet],
  );
  if (!layersOpen || !linePickerOpen) return null;
  const display = routeDisplayContext(
    activeRoutes,
    showInactiveLines,
    showFavoritesOnly,
    favoriteSet,
  );
  const back = () => setScene({ linePickerOpen: false });
  const picked = new Set(filter);
  return (
    <LinePicker
      id={LINE_FILTER_PICKER_ID}
      title="Show these lines"
      label="Filter lines"
      mode="multi"
      routes={routes}
      display={display}
      starred={favoriteSet}
      isSelected={(route) => picked.has(route)}
      isDimmed={(route) => active && !picked.has(route)}
      chipLabel={(route) => route}
      onChip={toggle}
      onLongPress={toggleFavorite}
      onClose={back}
      closeLabel="Done"
      closeText="Done"
      placement={{ kind: "layers" }}
      autoFocus
      hint={active ? `${lineFilterSummary(filter)} · hold to favorite` : "Tap lines to show · hold to favorite"}
      headerActions={
        active ? (
          <button type="button" class="line-choice__text-btn" onClick={clear}>
            Show all
          </button>
        ) : null
      }
    />
  );
}
