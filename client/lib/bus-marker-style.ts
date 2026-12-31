import { routeChipTextColor } from "@config/route-palette";
import {
  routeDisplayContext,
  routeLineBaseColor,
  routeLineDisplayKind,
  type RouteLineDisplayContext,
} from "./route-line-display";

export function busMarkerRouteColor(route: string, ctx: RouteLineDisplayContext): string {
  return routeLineBaseColor(route, ctx);
}

export function busMarkerLabelColor(routeColor: string): string {
  return routeChipTextColor(routeColor);
}

export function busMarkerIsIdle(route: string, ctx: RouteLineDisplayContext): boolean {
  const kind = routeLineDisplayKind(route, ctx);
  return kind === "idle-grey" || kind === "idle-colored";
}

export function busMarkerDisplayContext(
  activeRoutes: ReadonlySet<string> | null,
  showAllRouteColors: boolean,
): RouteLineDisplayContext {
  return routeDisplayContext(activeRoutes, showAllRouteColors);
}