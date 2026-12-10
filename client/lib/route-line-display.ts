import { dedupeDistinctColorsInOrder, MAX_STRIPES } from "@config/line-overlaps";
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
  /** Layers “Inactive lines” pill: idle lines use faded route hues instead of grey. */
  showInactiveRouteColors: boolean;
  /** Layers “Favorites” pill: non-favorite lines use the idle treatment. */
  showFavoritesOnly: boolean;
  favoriteRoutes: ReadonlySet<string>;
};

export function routeDisplayContext(
  activeRoutes: ReadonlySet<string> | null,
  showInactiveRouteColors: boolean,
  showFavoritesOnly = false,
  favoriteRoutes: ReadonlySet<string> = new Set(),
): RouteLineDisplayContext {
  return {
    activeRoutes,
    showInactiveRouteColors,
    showFavoritesOnly,
    favoriteRoutes,
  };
}

function idleKind(ctx: RouteLineDisplayContext): "idle-grey" | "idle-colored" {
  return ctx.showInactiveRouteColors ? "idle-colored" : "idle-grey";
}

function filteredByFavorites(route: string, ctx: RouteLineDisplayContext): boolean {
  return (
    ctx.showFavoritesOnly &&
    ctx.favoriteRoutes.size > 0 &&
    !ctx.favoriteRoutes.has(route)
  );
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
  if (filteredByFavorites(route, ctx)) return idleKind(ctx);
  if (!ctx.activeRoutes) return "unknown";
  if (ctx.activeRoutes.has(route)) return "running";
  return idleKind(ctx);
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
  showFavoritesOnly = false,
  favoriteRoutes: ReadonlySet<string> = new Set(),
): RouteLineDisplayContext {
  return routeDisplayContext(
    activeRoutes,
    showInactiveRouteColors,
    showFavoritesOnly,
    favoriteRoutes,
  );
}

/** Live buses on the map when the favorites filter is active. */
export function routeVisibleForLiveBus(
  route: string,
  ctx: RouteLineDisplayContext,
): boolean {
  if (filteredByFavorites(route, ctx)) return false;
  return true;
}

/**
 * Distinct display colors for one overlap segment — stripe count (`n`) and bundle bands.
 * Dedupes by resolved color after idle-grey / idle-colored / running resolution.
 */
export function distinctOverlapDisplayColors(
  routes: readonly string[],
  ctx: RouteLineDisplayContext,
  maxStripes: number = MAX_STRIPES,
): string[] {
  const resolved = routes.map((route) => routeLineBaseColor(route, ctx));
  return dedupeDistinctColorsInOrder(resolved, maxStripes);
}