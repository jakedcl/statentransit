import { routeMapColor } from "@config/route-palette";
import {
  INACTIVE_LINE_COLOR,
  inactiveRouteColor,
  mutedColor,
} from "./route-line-colors";

export type LineActivity = (route: string) => boolean;

/** How inactive (not running) routes are drawn on the map and in the legend. */
export type RouteLineDisplayContext = {
  activeRoutes: ReadonlySet<string> | null;
  /** Layers “Route colors” pill: idle lines use faded route hues instead of grey. */
  showInactiveRouteColors: boolean;
};

export function routeDisplayContext(
  activeRoutes: ReadonlySet<string> | null,
  showInactiveRouteColors: boolean,
): RouteLineDisplayContext {
  return { activeRoutes, showInactiveRouteColors };
}

export type RouteLineDisplayKind =
  | "unknown"
  | "running"
  | "idle-grey"
  | "idle-colored";

export function routeLineDisplayKind(
  route: string,
  ctx: RouteLineDisplayContext,
): RouteLineDisplayKind {
  if (!ctx.activeRoutes) return "unknown";
  if (ctx.activeRoutes.has(route)) return "running";
  return ctx.showInactiveRouteColors ? "idle-colored" : "idle-grey";
}

/** Legend chips, line picker, and overlap color lists read this. */
export function routeLineBaseColor(route: string, ctx: RouteLineDisplayContext): string {
  const base = routeMapColor(route);
  switch (routeLineDisplayKind(route, ctx)) {
    case "unknown":
    case "running":
      return base;
    case "idle-grey":
      return INACTIVE_LINE_COLOR;
    case "idle-colored":
      return inactiveRouteColor(base);
  }
}

/** GeoJSON `lc` / `lm` on base line features (selection uses `lm`). */
export function routeLineMapColors(
  route: string,
  ctx: RouteLineDisplayContext,
): { lc: string; lm: string } {
  const lc = routeLineBaseColor(route, ctx);
  if (lc === INACTIVE_LINE_COLOR) return { lc, lm: lc };
  return { lc, lm: mutedColor(lc) };
}

export function routeLineDisplayFromActivity(
  activeRoutes: ReadonlySet<string> | null,
  showInactiveRouteColors: boolean,
): RouteLineDisplayContext {
  return routeDisplayContext(activeRoutes, showInactiveRouteColors);
}

/** For overlap segments: same list powers stripe count and bundle offsets. */
export function overlapDisplayColors(
  routes: readonly string[],
  isActive: LineActivity,
  ctx: RouteLineDisplayContext,
  stripeColors: (
    routes: readonly string[],
    isActive: (route: string) => boolean,
    colorOf: (route: string) => string,
    max?: number,
    idle?: { grey?: string; colorOf?: (route: string) => string },
  ) => string[],
  maxStripes: number,
): string[] {
  if (ctx.showInactiveRouteColors) {
    const base = (r: string) => routeLineBaseColor(r, ctx);
    return stripeColors(routes, isActive, base, maxStripes, { colorOf: base });
  }
  return stripeColors(routes, isActive, routeMapColor, maxStripes, {
    grey: INACTIVE_LINE_COLOR,
  });
}