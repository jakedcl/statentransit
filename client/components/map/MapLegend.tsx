import { groupRoutesForLegend } from "@config/route-palette";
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
  const groups = groupRoutesForLegend(routes);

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
      {groups.map((group) => (
        <section
          key={group.label}
          class="map-legend__group"
          aria-label={group.label}
        >
          <p class="map-legend__group-label">{group.label}</p>
          <div class="map-legend__toggles">
            {group.routes.map((route) => (
              <LineToggle
                key={route}
                route={route}
                pressed={!hidden.has(route)}
                onToggle={onToggle}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
