import { routeChipTextColor, routeMapColor } from "@config/route-palette";

export function NetworkMapLegend({
  routes,
  hidden,
  soloRoute,
  onToggle,
  onSolo,
  onClearSolo,
}: {
  routes: string[];
  hidden: Set<string>;
  soloRoute: string | null;
  onToggle: (route: string) => void;
  onSolo: (route: string) => void;
  onClearSolo: () => void;
}) {
  return (
    <div class="network-map-legend" aria-label="Route layers">
      {soloRoute ? (
        <button type="button" class="network-map-solo-clear" onClick={onClearSolo}>
          Show all lines
        </button>
      ) : null}
      <div class="network-map-chips">
        {routes.map((route) => {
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
    </div>
  );
}