/** In-scope routes for Staten Transit today (SIM express); prefix keeps NYC expansion generic. */
export const ROUTE_SCOPE_PREFIX = "SIM";

export function isInRouteScope(routeShortName: string | null | undefined): boolean {
  if (!routeShortName) return false;
  return routeShortName.trim().toUpperCase().startsWith(ROUTE_SCOPE_PREFIX);
}

export function filterArrivalsToScope<T extends { routeShortName: string }>(
  arrivals: T[],
): T[] {
  return arrivals.filter((a) => isInRouteScope(a.routeShortName));
}

export function routeListInScope(routes: Iterable<string>): string[] {
  return [...routes].filter(isInRouteScope);
}