import { shortRouteName } from "@config/route-identity";
import { routeMarkerLabel } from "@config/route-marker-label";
import { routeChipTextColor, routeMapColor } from "@config/route-palette";
import { INACTIVE_LINE_COLOR, inactiveRouteColor, mutedColor } from "./route-line-colors";

export function routeLabel(route: string, compact = false): string {
  return (compact && routeMarkerLabel(route)) || shortRouteName(route);
}

export type RoutePillTone = "default" | "muted" | "inactive" | "idle-colored";

export function routeColorForTone(route: string, tone: RoutePillTone = "default"): string {
  const base = routeMapColor(route);
  if (tone === "inactive") return INACTIVE_LINE_COLOR;
  if (tone === "idle-colored") return inactiveRouteColor(base);
  if (tone === "muted") return mutedColor(base);
  return base;
}

export function routePillColors(
  route: string,
  tone: RoutePillTone = "default",
): {
  background: string;
  color: string;
  routeColor: string;
} {
  const routeColor = routeMapColor(route);
  const background = routeColorForTone(route, tone);
  return {
    background,
    color: routeChipTextColor(background),
    routeColor,
  };
}