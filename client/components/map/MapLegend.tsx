import { legendRouteOrder } from "@config/route-palette";
import { Button } from "../ui/Button";
import { LineToggle } from "./LineToggle";

export function MapLegend({
  routes,
  selected,
  onSelect,
  onClear,
}: {
  routes: string[];
  selected: string | null;
  onSelect: (route: string) => void;
  onClear: () => void;
}) {
  const ordered = legendRouteOrder(routes);

  return (
    <div class="map-legend" aria-label="Routes">
      <div class="map-legend__toolbar">
        {selected ? (
          <Button variant="secondary" onClick={onClear}>
            Show all routes
          </Button>
        ) : (
          <p class="map-legend__hint">Tap a route, a line, or a bus to highlight it.</p>
        )}
      </div>
      <div class="map-legend__routes">
        {ordered.map((route) => (
          <LineToggle
            key={route}
            route={route}
            selected={selected === route}
            dimmed={selected !== null && selected !== route}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}
