import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routeMarkerLabel, routeMarkerLabelSizeClass } from "@config/route-marker-label";

export function LineToggle({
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
  const onColor = routeChipTextColor(color);
  const suffix = routeMarkerLabel(route);
  const tight = routeMarkerLabelSizeClass(suffix);
  const state = selected
    ? " map-legend-route--selected"
    : dimmed
      ? " map-legend-route--dimmed"
      : "";

  return (
    <button
      type="button"
      class={`map-legend-route${state}`}
      style={{
        background: color,
        color: onColor,
        borderColor: color,
        "--route-color": color,
      }}
      aria-pressed={selected}
      aria-label={`Highlight ${route} on the map`}
      onClick={() => onSelect(route)}
    >
      <span class={`map-legend-route__label ${tight}`} aria-hidden="true">
        {suffix || route}
      </span>
    </button>
  );
}
