import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { routePageHref } from "./ui/RouteBadge";

/** Large left-aligned route header pill (link to route page). */
export function RouteBullet({
  route,
  large = false,
  running = true,
}: {
  route: string;
  large?: boolean;
  running?: boolean;
}) {
  const bg = routeMapColor(route);
  const fg = routeChipTextColor(bg);
  const classes = [
    "route-bullet",
    "route-bullet--express",
    large ? "route-bullet--lg" : "",
    running ? "" : "route-bullet--idle",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <a
      href={routePageHref(route)}
      class={classes}
      style={{ background: bg, color: fg, borderColor: bg }}
      aria-label={`Route ${route}${running ? "" : ", not running now"}`}
    >
      {route}
    </a>
  );
}