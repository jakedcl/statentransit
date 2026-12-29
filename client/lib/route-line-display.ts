import { dedupeDistinctColorsInOrder, MAX_STRIPES } from "@config/line-overlaps";
import { effectiveLineFilter, lineFilterAllows } from "@config/line-filter";
import { routeColorForTone, routeLabel } from "./route-display";
import {
  INACTIVE_LINE_COLOR,
  mutedColor,
} from "./route-line-colors";

export type LineActivity = (route: string) => boolean;

/** How inactive (not running) routes are drawn on the map and in the legend. */
export type RouteLineDisplayContext = {
  activeRoutes: ReadonlySet<string> | null;
  /** Layers “Inactive lines” pill: idle lines use faded route hues instead of grey. */
  showInactiveRouteColors: boolean;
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
  showInactiveRouteColors: boolean,
  showFavoritesOnly = false,
  favoriteRoutes: ReadonlySet<string> = new Set(),
  focusRoute: string | null = null,
  embedShowcase = false,
): RouteLineDisplayContext {
  return {
    activeRoutes,
    showInactiveRouteColors,
    showFavoritesOnly,
    favoriteRoutes,
    focusRoute,
    embedShowcase,
  };
}

function idleKind(ctx: RouteLineDisplayContext): "idle-grey" | "idle-colored" {
  return ctx.showInactiveRouteColors ? "idle-colored" : "idle-grey";
}

/** Favorites mode is on and there is at least one favorite to show. */
export function favoritesModeActive(ctx: RouteLineDisplayContext): boolean {
  return ctx.showFavoritesOnly && ctx.favoriteRoutes.size > 0;
}

/** Favorites mode greys this route (lines, stops and buses). */
export function routeMutedByFavorites(route: string, ctx: RouteLineDisplayContext): boolean {
  return (
    favoritesModeActive(ctx) &&
    route !== ctx.focusRoute &&
    !ctx.favoriteRoutes.has(route)
  );
}

export type MapRouteFocus = "hidden" | "muted" | "shown";

/**
 * How the map shows one route when the line filter and favorites mode are both on.
 * This is the only place the two are combined:
 *
 * 1. Line filter (Layers → SIM lines): routes you did not pick are **hidden**. The route
 *    you opened (`focusRoute`) always passes, see `effectiveLineFilter`.
 * 2. Favorites mode (map star button): of the routes still shown, non-favorites are
 *    **muted** (grey lines, faded stops, grey buses), never hidden. The route you opened
 *    is not muted.
 * 3. Everything else is **shown**. Activity then picks the color: running routes use their
 *    own color, an idle favorite in favorites mode uses its faded own color, and other
 *    idle routes follow the “Inactive lines” pill (see `routeLineDisplayKind`).
 */
export function mapRouteFocus(
  route: string,
  lineFilter: readonly string[],
  ctx: RouteLineDisplayContext,
): MapRouteFocus {
  if (!lineFilterAllows(effectiveLineFilter(lineFilter, ctx.focusRoute), route)) {
    return "hidden";
  }
  if (routeMutedByFavorites(route, ctx)) return "muted";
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
  | "idle-grey"
  | "idle-colored";

export function routeLineDisplayKind(
  route: string,
  ctx: RouteLineDisplayContext,
): RouteLineDisplayKind {
  if (routeMutedByFavorites(route, ctx)) return "idle-grey";
  if (ctx.embedShowcase) return "running";
  if (!ctx.activeRoutes) return "unknown";
  if (ctx.activeRoutes.has(route)) return "running";
  // An idle favorite keeps its own (faded) hue so it reads as "no service", not "not a favorite".
  if (favoritesModeActive(ctx) && ctx.favoriteRoutes.has(route)) return "idle-colored";
  return idleKind(ctx);
}

/** Legend chips, line picker, and overlap color lists read this. */
export function routeLineBaseColor(route: string, ctx: RouteLineDisplayContext): string {
  const name = routeLabel(route);
  const kind = routeLineDisplayKind(name, ctx);
  return routeColorForTone(name, kind === "idle-grey" ? "inactive" :
    kind === "idle-colored" ? "idle-colored" : "default");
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
  const colored = routes.filter((route) => routeLineDisplayKind(route, ctx) !== "idle-grey");
  const drawn = colored.length > 0 ? colored : routes;
  const resolved = drawn.map((route) => routeLineBaseColor(route, ctx));
  return dedupeDistinctColorsInOrder(resolved, maxStripes);
}