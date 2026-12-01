import {
  groupRoutesForLegend,
  routeChipTextColor,
  routeMapColor,
} from "@config/route-palette";

export function NetworkMapLegend({
  routes,
  hidden,
  soloRoute,
  onToggle,
  onSolo,
  onClearSolo,
  onShowAll,
  onHideAll,
}: {
  routes: string[];
  hidden: Set<string>;
  soloRoute: string | null;
  onToggle: (route: string) => void;
  onSolo: (route: string) => void;
  onClearSolo: () => void;
  onShowAll: () => void;
  onHideAll: () => void;
}) {
  const groups = groupRoutesForLegend(routes);

  return (
    <div class="network-map-legend" aria-label="Route layers">
      <div class="network-map-legend-toolbar">
        <button type="button" class="network-map-legend-btn" onClick={onShowAll}>
          All
        </button>
        <button type="button" class="network-map-legend-btn" onClick={onHideAll}>
          None
        </button>
        {soloRoute ? (
          <button type="button" class="network-map-solo-clear" onClick={onClearSolo}>
            Show all lines
          </button>
        ) : null}
      </div>
      <div class="network-map-chips-scroll">
        {groups.map((group) => (
          <section key={group.label} class="network-map-chip-group" aria-label={group.label}>
            <p class="network-map-chip-group-label">{group.label}</p>
            <div class="network-map-chips">
              {group.routes.map((route) => {
                const color = routeMapColor(route);
                const text = routeChipTextColor(color);
                const off = hidden.has(route);
                const solo = soloRoute === route;
                return (
                  <button
                    key={route}
                    type="button"
                    class={`network-map-chip${off ? " network-map-chip--off" : ""}${solo ? " network-map-chip--solo" : ""}`}
                    style={{
                      background: off ? "#e8eef8" : color,
                      color: off ? "#64748b" : text,
                      borderColor: color,
                    }}
                    aria-pressed={!off}
                    aria-label={`${route}${off ? " hidden" : ""}${solo ? ", solo" : ""}`}
                    onClick={() => onToggle(route)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onSolo(route);
                    }}
                    onPointerDown={(e) => {
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      const target = e.currentTarget as HTMLButtonElement;
                      const timer = window.setTimeout(() => onSolo(route), 500);
                      const clear = () => {
                        window.clearTimeout(timer);
                        target.removeEventListener("pointerup", clear);
                        target.removeEventListener("pointercancel", clear);
                        target.removeEventListener("pointerleave", clear);
                      };
                      target.addEventListener("pointerup", clear);
                      target.addEventListener("pointercancel", clear);
                      target.addEventListener("pointerleave", clear);
                    }}
                  >
                    {route}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}