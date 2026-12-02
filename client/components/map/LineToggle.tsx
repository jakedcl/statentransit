import { routeChipTextColor, routeMapColor } from "@config/route-palette";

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
      aria-label={`${route}${pressed ? ", shown" : ", hidden"}`}
      onClick={() => onToggle(route)}
    >
      {route}
    </button>
  );
}
