import {
  DEFAULT_AGENCY_ID,
  getAgency,
  getDefaultAgency,
} from "./agencies.ts";

/** In-scope route short name prefix for the default (MTA SIM) agency. */
export const ROUTE_SCOPE_PREFIX = getDefaultAgency().routeShortPrefix;

export function isInRouteScope(routeShortName: string | null | undefined): boolean {
  return isInRouteScopeForAgency(routeShortName, DEFAULT_AGENCY_ID);
}

export function isInRouteScopeForAgency(
  routeShortName: string | null | undefined,
  agencyId: string,
): boolean {
  if (!routeShortName) return false;
  const prefix = getAgency(agencyId).routeShortPrefix;
  return routeShortName.trim().toUpperCase().startsWith(prefix);
}

export function filterArrivalsToScope<T extends { routeShortName: string }>(
  arrivals: T[],
  agencyId: string = DEFAULT_AGENCY_ID,
): T[] {
  return arrivals.filter((a) => isInRouteScopeForAgency(a.routeShortName, agencyId));
}

export function routeListInScope(
  routes: Iterable<string>,
  agencyId: string = DEFAULT_AGENCY_ID,
): string[] {
  return [...routes].filter((r) => isInRouteScopeForAgency(r, agencyId));
}

/** Numeric route id then optional suffix (3 before 31; 4 before 4C before 4X). SIM-only sort order. */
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