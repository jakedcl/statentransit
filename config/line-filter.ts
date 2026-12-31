import { sortSimRouteShortNames } from "./scope.ts";

/**
 * Rider-picked SIM lines (Layers → tap a line chip). An empty list means
 * "no filter": every line shows, exactly as before the filter existed.
 *
 * The filter greys other lines, hiding their stops and buses from the map and the
 * Nearby stops list and stop cards. It never hides a line the rider explicitly
 * opened (route page, `?route=` highlight); see `effectiveLineFilter`.
 */
export type LineFilter = readonly string[];

export function lineFilterActive(filter: LineFilter): boolean {
  return filter.length > 0;
}

/** True when `route` should show under `filter` (no filter → every route). */
export function lineFilterAllows(filter: LineFilter, route: string): boolean {
  return filter.length === 0 || filter.includes(route);
}

/** A predicate for list code, or `undefined` when nothing is filtered. */
export function lineFilterPredicate(
  filter: LineFilter,
): ((route: string) => boolean) | undefined {
  if (filter.length === 0) return undefined;
  const set = new Set(filter);
  return (route) => set.has(route);
}

/**
 * The filter as applied to a screen: a route the rider explicitly opened
 * (selected route, highlighted route) always shows, even when it is not picked.
 * No filter stays no filter.
 */
export function effectiveLineFilter(
  filter: LineFilter,
  ...alwaysShow: (string | null | undefined)[]
): string[] {
  if (filter.length === 0) return [];
  const routes = new Set(filter);
  for (const route of alwaysShow) if (route) routes.add(route);
  return sortSimRouteShortNames([...routes]);
}

/** Add or remove one route; the result stays sorted by route number. */
export function toggleLineFilterRoute(filter: LineFilter, route: string): string[] {
  const routes = new Set(filter);
  if (routes.has(route)) routes.delete(route);
  else routes.add(route);
  return sortSimRouteShortNames([...routes]);
}

/** Same filter, compared by content (scene updates skip no-op writes). */
export function sameLineFilter(a: LineFilter, b: LineFilter): boolean {
  return a.length === b.length && a.every((route, i) => route === b[i]);
}
