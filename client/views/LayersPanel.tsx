import { useEffect, useRef } from "preact/hooks";
import { legendRouteOrder, routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routeMarkerLabel, routeMarkerLabelSizeClass } from "@config/route-marker-label";
import { useScene } from "../shell/scene";
import { IconClose } from "../shell/shell-icons";

export const LAYERS_PANEL_ID = "layers-panel";
export const LAYERS_TOGGLE_ID = "layers-toggle";

function LineChip({
  route,
  selected,
  dimmed,
  onSelect,
}: {
  route: string;
  selected: boolean;
  dimmed: boolean;
  onSelect: (route: string) => void;
}) {
  const color = routeMapColor(route);
  const suffix = routeMarkerLabel(route);
  const state = selected
    ? " layers-line--selected"
    : dimmed
      ? " layers-line--dimmed"
      : "";
  return (
    <button
      type="button"
      class={`layers-line${state}`}
      style={{
        background: color,
        color: routeChipTextColor(color),
        borderColor: color,
        "--route-color": color,
      }}
      aria-pressed={selected}
      aria-label={`Highlight ${route} on the map`}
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
  const { layersOpen, setLayersOpen, selectedRoute, networkRoutes, showBuses, setScene } =
    useScene();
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
  const select = (route: string) =>
    setScene({ selectedRoute: selectedRoute === route ? null : route, selectedBusId: null });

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

      <div class="layers-panel__lines">
        <div class="layers-panel__subhead">
          <h3 class="layers-panel__label">SIM lines</h3>
          {selectedRoute ? (
            <button
              type="button"
              class="layers-panel__clear"
              onClick={() => setScene({ selectedRoute: null, selectedBusId: null })}
            >
              Show all lines
            </button>
          ) : (
            <p class="layers-panel__hint">Tap a line to highlight it.</p>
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
