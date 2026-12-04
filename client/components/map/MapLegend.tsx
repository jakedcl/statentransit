import { legendRouteOrder } from "@config/route-palette";
import { Button } from "../ui/Button";
import { LineToggle } from "./LineToggle";

export function MapLegend({
  routes,
  hidden,
  onToggle,
  onShowAll,
  onHideAll,
}: {
  routes: string[];
  hidden: Set<string>;
  onToggle: (route: string) => void;
  onShowAll: () => void;
  onHideAll: () => void;
}) {
  const ordered = legendRouteOrder(routes);

  return (
    <div class="map-legend" aria-label="Route layers">
      <div class="map-legend__toolbar">
        <Button variant="secondary" onClick={onShowAll}>
          All lines
        </Button>
        <Button variant="secondary" onClick={onHideAll}>
          None
        </Button>
      </div>
      <div class="map-legend__routes">
        {ordered.map((route) => (
          <LineToggle
            key={route}
            route={route}
            pressed={!hidden.has(route)}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}