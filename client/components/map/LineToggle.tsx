import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routeMarkerLabel, routeMarkerLabelSizeClass } from "@config/route-marker-label";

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
  const suffix = routeMarkerLabel(route);
  const tight = routeMarkerLabelSizeClass(suffix);

  return (
    <button
      type="button"
      class={`map-legend-route${pressed ? " map-legend-route--on" : " map-legend-route--off"}`}
      style={
        pressed
          ? {
              background: color,
              color: onColor,
              borderColor: color,
            }
          : {
              color,
              borderColor: color,
            }
      }
      aria-pressed={pressed}
      aria-label={`${pressed ? "Hide" : "Show"} ${route} on the map`}
      onClick={() => onToggle(route)}
    >
      <span class={`map-legend-route__label ${tight}`} aria-hidden="true">
        {suffix || route}
      </span>
    </button>
  );
}