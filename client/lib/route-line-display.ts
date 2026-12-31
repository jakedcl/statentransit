import { dedupeDistinctColorsInOrder, MAX_STRIPES } from "@config/line-overlaps";
import { routeColorForTone, routeLabel } from "./route-display";

/** How inactive (not running) routes are drawn on the map and in the legend. */
export type RouteLineDisplayContext = {
  activeRoutes: ReadonlySet<string> | null;
  picked: readonly string[];
  byDirection?: ReadonlySet<string>[];
  /** Show every eligible route at full color, independent of service. */
  showAllRouteColors: boolean;
  /** Map “Favorites” button: non-favorite lines, stops and buses are greyed. */
  showFavoritesOnly: boolean;
  favoriteRoutes: ReadonlySet<string>;
  /** The route the user opened: never greyed by favorites mode (like the line filter). */
  focusRoute: string | null;
  /** Embed showcase: every SIM line uses full route color (no idle grey). */
  embedShowcase?: boolean;
};

export function routeDisplayContext(
  activeRoutes: ReadonlySet<string> | null,
  showAllRouteColors: boolean,
  showFavoritesOnly = false,
  favoriteRoutes: ReadonlySet<string> = new Set(),
  focusRoute: string | null = null,
  embedShowcase = false,
  picked: readonly string[] = [],
): RouteLineDisplayContext {
  return {
    activeRoutes,
    showAllRouteColors,
    showFavoritesOnly,
    favoriteRoutes,
    focusRoute,
    embedShowcase,
    picked,
  };
}

/** Favorites mode is on and there is at least one favorite to show. */
export function favoritesModeActive(ctx: RouteLineDisplayContext): boolean {
  return !ctx.picked.length && ctx.showFavoritesOnly && ctx.favoriteRoutes.size > 0;
}

/** Favorites mode greys this route (lines, stops and buses). */
export function routeMutedByFavorites(route: string, ctx: RouteLineDisplayContext): boolean {
  return (
    favoritesModeActive(ctx) &&
    route !== ctx.focusRoute &&
    !ctx.favoriteRoutes.has(route)
  );
}

/** A focus temporarily lifts one route above the rider's saved comparison. */
export function mapRouteFocus(
  route: string,
  lineFilter: readonly string[],
  ctx: RouteLineDisplayContext,
): "muted" | "shown" {
  if (route === ctx.focusRoute) return "shown";
  if (lineFilter.length) return lineFilter.includes(route) ? "shown" : "muted";
  if (ctx.focusRoute || routeMutedByFavorites(route, ctx)) return "muted";
  return "shown";
}

/** A stop is muted only when every route that boards there is muted. */
export function stopMutedByFavorites(
  routes: readonly string[],
  ctx: RouteLineDisplayContext,
): boolean {
  if (!favoritesModeActive(ctx) || routes.length === 0) return false;
  return routes.every((route) => routeMutedByFavorites(route, ctx));
}

export type RouteLineDisplayKind =
  | "unknown"
  | "running"
  | "emphasized"
  | "idle-grey"
  | "idle-colored";

export function routeLineDisplayKind(
  route: string,
  ctx: RouteLineDisplayContext,
): RouteLineDisplayKind {
  if (mapRouteFocus(route, ctx.picked, ctx) === "muted") return "idle-grey";
  if (ctx.embedShowcase || ctx.focusRoute === route || ctx.picked.includes(route)) return "emphasized";
  if (!ctx.activeRoutes) return "unknown";
  if (ctx.activeRoutes.has(route)) return "running";
  return ctx.showAllRouteColors ? "emphasized" : "idle-colored";
}

/** Legend chips, line picker, and overlap color lists read this. */
export function routeLineBaseColor(route: string, ctx: RouteLineDisplayContext): string {
  const name = routeLabel(route);
  const kind = routeLineDisplayKind(name, ctx);
  return routeColorForTone(name, kind === "idle-grey" ? "inactive" :
    kind === "idle-colored" ? "idle-colored" : "default");
}

export function routeLineDisplayFromActivity(
  activeRoutes: ReadonlySet<string> | null,
  showAllRouteColors: boolean,
  showFavoritesOnly = false,
  favoriteRoutes: ReadonlySet<string> = new Set(),
): RouteLineDisplayContext {
  return routeDisplayContext(
    activeRoutes,
    showAllRouteColors,
    showFavoritesOnly,
    favoriteRoutes,
  );
}

/**
 * Distinct display colors for one overlap segment — stripe count (`n`) and bundle bands.
 * Grey routes take no part: a street shared by grey and colored routes is striped (or
 * bundled) in the colored ones only. A street where every route is grey is one plain grey line.
 * Dedupes by resolved color after idle-grey / idle-colored / running resolution.
 */
export function distinctOverlapDisplayColors(
  routes: readonly string[],
  ctx: RouteLineDisplayContext,
  maxStripes: number = MAX_STRIPES,
): string[] {
  // Prefer full colors over idle tints, then fall back to a single neutral stroke.
  const full: string[] = [];
  const idle: string[] = [];
  for (const route of routes) {
    const kind = routeLineDisplayKind(route, ctx);
    if (kind === "idle-colored") idle.push(route);
    else if (kind !== "idle-grey") full.push(route);
  }
  const drawn = full.length ? full : idle.length ? idle : routes.slice(0, 1);
  const resolved = drawn.map((route) => routeLineBaseColor(route, ctx));
  return dedupeDistinctColorsInOrder(resolved, maxStripes);
}