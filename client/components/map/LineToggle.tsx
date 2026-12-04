import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routePageHref } from "../ui/RouteBadge";

export function LineToggle({
  route,
  pressed,
  onToggle,
}: {
  route: string;
  pressed: boolean;
  onToggle: (route: string) => void;
}) {
  const color = routeMapColor(route);
  const onColor = routeChipTextColor(color);

  return (
    <div class="map-line-chip">
      <a href={routePageHref(route)} class="map-line-chip__route">
        {route}
      </a>
      <button
        type="button"
        class={`map-line-toggle${pressed ? " map-line-toggle--on" : ""}`}
        style={
          pressed
            ? {
                background: color,
                color: onColor,
                borderColor: color,
              }
            : undefined
        }
        aria-pressed={pressed}
        aria-label={`${pressed ? "Hide" : "Show"} ${route} on the map`}
        onClick={() => onToggle(route)}
      >
        <span aria-hidden="true">{pressed ? "●" : "○"}</span>
      </button>
    </div>
  );
}