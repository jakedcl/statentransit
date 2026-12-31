import { useEffect, useMemo, useRef } from "preact/hooks";
import { legendRouteOrder } from "@config/route-palette";
import { LineChip } from "../components/LinePicker";
import { Switch } from "../components/ui/Switch";
import { routeDisplayContext } from "../lib/route-line-display";
import { useLineFilter } from "../lib/line-filter";
import { sortRoutesFavoritesFirst, useRouteFavorites } from "../lib/favorites";
import { nycferryEnabled, siferryEnabled } from "@config/multimodal-hubs";
import { useScene } from "../shell/scene";
import { IconClose } from "../shell/shell-icons";
import { useLingering } from "../lib/motion";

export const LAYERS_PANEL_ID = "layers-panel";
export const LAYERS_TOGGLE_ID = "layers-toggle";
const LINES_LEGEND_ID = "layers-lines-legend";

export function lineFilterSummary(filter: readonly string[]): string {
  if (filter.length === 0) return "All lines";
  if (filter.length === 1) return `${filter[0]} highlighted`;
  return `${filter.length} highlighted`;
}

/**
 * Highlight lines: a compact card floating over the map (not a route). It only edits what the
 * map shows (lines, buses), so it never navigates and closing it
 * leaves the current view exactly as it was. Each SIM line chip toggles the shared line
 * filter in place (no second picker).
 */
export function LayersPanel() {
  const {
    layersOpen,
    setLayersOpen,
    networkRoutes,
    activeRoutes,
    showAllRouteColors,
    selectedRoute,
    showBuses,
    showFerry,
    showNycFerry,
    embedShowcase,
    setScene,
  } = useScene();
  const { favoriteSet, toggle: toggleFavorite } = useRouteFavorites();
  const { filter, active: filterActive, set, toggle, clear: clearFilter } = useLineFilter();
  const panel = useLingering(layersOpen || null);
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
    showAllRouteColors,
    false,
    favoriteSet,
    selectedRoute,
    embedShowcase,
    filter,
  );

  if (!panel.shown) return null;
  const idle = activeRoutes && filter.filter((route) => !activeRoutes.has(route));
  const hint = filterActive
    ? lineFilterSummary(filter) + (idle?.length ? ` · ${idle.length} not running` : "")
    : "Tap lines to compare. Other lines stay gray.";

  return (
    <section
      id={LAYERS_PANEL_ID}
      ref={panelRef}
      class="layers-panel"
      role="group"
      aria-label="Highlight lines"
      tabIndex={-1}
      data-closing={panel.closing ? "" : undefined}
      inert={panel.closing}
    >
      <div class="layers-panel__head">
        <h2 class="layers-panel__title">Highlight lines</h2>
        {routes.length > 0 && !routes.every((route) => picked.has(route)) ? (
          <button type="button" class="layers-panel__clear" onClick={() => set(networkRoutes)}>
            Select all
          </button>
        ) : null}
        {filterActive ? (
          <button type="button" class="layers-panel__clear" aria-label="Clear selection" onClick={clearFilter}>
            Clear
          </button>
        ) : null}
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

      <div class="layers-panel__lines">
        <div class="layers-panel__subhead">
          <h3 class="layers-panel__label" id={`${LINES_LEGEND_ID}-label`}>
            {hint}
          </h3>
        </div>
        {routes.length ? (
          <div
            id={LINES_LEGEND_ID}
            class="layers-panel__routes"
            role="group"
            aria-labelledby={`${LINES_LEGEND_ID}-label`}
          >
            {routes.map((route) => (
              <LineChip
                key={route}
                route={route}
                selected={picked.has(route)}
                dimmed={(filterActive || !!selectedRoute) && !picked.has(route) && selectedRoute !== route}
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

      <div class="layers-panel__switches">
        <Switch
          label="Show buses"
          checked={showBuses}
          onToggle={() => setScene({ showBuses: !showBuses })}
        />
        <Switch
          label="Show all route colors"
          checked={showAllRouteColors}
          onToggle={() => setScene({ showAllRouteColors: !showAllRouteColors })}
        />
        {(siferryEnabled() || nycferryEnabled()) && !embedShowcase ? (
          <div class="layers-panel__ferry-switches">
            {siferryEnabled() ? (
              <Switch
                label="Show SI Ferry"
                checked={showFerry}
                iconSrc="/si-ferry-boat.png"
                iconClass="ui-switch__icon--si-ferry"
                onToggle={() => setScene({ showFerry: !showFerry })}
              />
            ) : null}
            {nycferryEnabled() ? (
              <Switch
                label="Show NYC Ferry"
                checked={showNycFerry}
                iconSrc="/nyc-ferry-mark.png"
                onToggle={() => setScene({ showNycFerry: !showNycFerry })}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}