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

/** Numeric route id then optional suffix (3 before 31; 4 before 4C before 4X). */
export function compareSimRouteShortNames(a: string, b: string): number {
  const parse = (name: string): [number, string] => {
    const m = /^SIM(\d+)([A-Za-z]*)$/.exec(name.trim());
    if (!m) return [Number.POSITIVE_INFINITY, name];
    return [Number(m[1]), m[2].toUpperCase()];
  };
  const [na, sa] = parse(a);
  const [nb, sb] = parse(b);
  if (na !== nb) return na - nb;
  return sa.localeCompare(sb);
}

export function sortSimRouteShortNames(routes: readonly string[]): string[] {
  return [...routes].sort(compareSimRouteShortNames);
}