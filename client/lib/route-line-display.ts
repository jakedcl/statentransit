import { MAX_STRIPES } from "@config/line-overlaps";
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

/**
 * Collapse a color list to first-seen distinct values (stable route order upstream).
 * One rule for dash stripes and z16+ side-by-side bundles.
 */
export function dedupeDistinctColorsInOrder(
  colors: readonly string[],
  max: number = MAX_STRIPES,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const color of colors) {
    if (seen.has(color)) continue;
    seen.add(color);
    out.push(color);
    if (out.length >= max) break;
  }
  return out;
}

/** Resolved map/legend color for one route on a shared street (before selection mute paint). */
export function overlapRouteResolvedColor(
  route: string,
  _isActive: LineActivity,
  ctx: RouteLineDisplayContext,
): string {
  return routeLineBaseColor(route, ctx);
}

/**
 * Distinct display colors for one overlap segment — stripe count (`n`) and bundle bands.
 * Dedupes by resolved color after idle-grey / idle-colored / running resolution.
 */
export function distinctOverlapDisplayColors(
  routes: readonly string[],
  isActive: LineActivity,
  ctx: RouteLineDisplayContext,
  maxStripes: number = MAX_STRIPES,
): string[] {
  const resolved = routes.map((route) => overlapRouteResolvedColor(route, isActive, ctx));
  return dedupeDistinctColorsInOrder(resolved, maxStripes);
}

/** @deprecated Prefer `distinctOverlapDisplayColors`; kept for importers/tests. */
export function overlapDisplayColors(
  routes: readonly string[],
  isActive: LineActivity,
  ctx: RouteLineDisplayContext,
  _stripeColors?: unknown,
  maxStripes: number = MAX_STRIPES,
): string[] {
  return distinctOverlapDisplayColors(routes, isActive, ctx, maxStripes);
}