import { useEffect, useRef } from "preact/hooks";
import { useLocation } from "wouter";
import { legendRouteOrder, routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routeMarkerLabel, routeMarkerLabelSizeClass } from "@config/route-marker-label";
import { INACTIVE_LINE_COLOR } from "../lib/network-line-style";
import { suppressNextHomeMapFocus } from "../lib/map-dismiss";
import { persistShowInactiveLines } from "@config/map-layer-prefs";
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

export function LineChip({
  route,
  selected,
  dimmed,
  inactive = false,
  onSelect,
}: {
  route: string;
  selected: boolean;
  dimmed: boolean;
  /** Not running (no live bus, none due within 30 minutes): the chip is grey like its line. */
  inactive?: boolean;
  onSelect: (route: string) => void;
}) {
  const color = inactive ? INACTIVE_LINE_COLOR : routeMapColor(route);
  const suffix = routeMarkerLabel(route);
  const state = selected
    ? " layers-line--selected"
    : dimmed
      ? " layers-line--dimmed"
      : "";
  return (
    <button
      type="button"
      class={`layers-line${state}${inactive ? " layers-line--idle" : ""}`}
      style={{
        background: color,
        color: routeChipTextColor(color),
        borderColor: color,
        "--route-color": color,
      }}
      aria-pressed={selected}
      aria-label={`Highlight ${route} on the map`}
      title={inactive ? "Not running right now" : undefined}
      onClick={() => onSelect(route)}
    >
      <span
        class={`layers-line__label ${routeMarkerLabelSizeClass(suffix)}`}
        aria-hidden="true"
      >
        {suffix || route}
      </span>
    </button>
  );
}

/**
 * Map layers: a compact card floating over the map (not a route). It only edits the
 * scene (highlighted line, bus visibility), so it never navigates and closing it
 * leaves the current view exactly as it was.
 */
export function LayersPanel() {
  const {
    layersOpen,
    setLayersOpen,
    selectedRoute,
    networkRoutes,
    activeRoutes,
    showBuses,
    showInactiveLines,
    travelDirectionFilter,
    setTravelDirectionFilter,
    setScene,
  } = useScene();
  const [path, navigate] = useLocation();
  const panelRef = useRef<HTMLElement>(null);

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

  if (!layersOpen) return null;

  const routes = legendRouteOrder(networkRoutes);
  // A legend tap does what tapping the line on the map does: open that route (stops list).
  const onRouteView = path.startsWith("/route/");
  const clearRoute = () => {
    if (onRouteView) {
      suppressNextHomeMapFocus();
      navigate("/");
      return;
    }
    setScene({ selectedRoute: null, selectedBusId: null });
  };
  const select = (route: string) =>
    selectedRoute === route ? clearRoute() : navigate(`/route/${encodeURIComponent(route)}`);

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
        <span>Show buses</span>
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
          <h3 class="layers-panel__label">SIM lines</h3>
          {selectedRoute ? (
            <button
              type="button"
              class="layers-panel__clear"
              onClick={clearRoute}
            >
              Show all lines
            </button>
          ) : (
            <p class="layers-panel__hint">Tap a line to see its stops.</p>
          )}
        </div>
        {routes.length ? (
          <div class="layers-panel__routes">
            {routes.map((route) => (
              <LineChip
                key={route}
                route={route}
                selected={selectedRoute === route}
                dimmed={selectedRoute !== null && selectedRoute !== route}
                inactive={activeRoutes ? !activeRoutes.has(route) : false}
                onSelect={select}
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
