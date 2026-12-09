import type { CompactNetworkVehicle, RouteStatusItem } from "./types";

/** A route counts as running if its first bus is due within this many minutes. */
export const ACTIVE_LOOKAHEAD_MIN = 30;

const NY_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Minutes since midnight in New York (GTFS `todayFirstMinutes` uses the same clock). */
export function nyMinutes(now: Date): number {
  const parts = Object.fromEntries(NY_TIME.formatToParts(now).map((p) => [p.type, p.value]));
  return (Number(parts.hour) % 24) * 60 + Number(parts.minute);
}

/** Running now, or first bus of today's service within the next 30 minutes. */
export function routeStatusIsActive(status: RouteStatusItem, now: Date = new Date()): boolean {
  if (status.running) return true;
  const first = status.todayFirstMinutes;
  if (first == null) return false;
  const until = first - nyMinutes(now);
  return until >= 0 && until <= ACTIVE_LOOKAHEAD_MIN;
}

/**
 * Routes to draw in color: those with a live vehicle in the vehicles feed, plus those the
 * schedule says are running or about to start. Either source may be unknown (`null`, not
 * loaded or failed); with both unknown there is no answer yet (`null`) and the map draws
 * every line normally.
 */
export function computeActiveRoutes(
  vehicles: ReadonlyArray<Pick<CompactNetworkVehicle, "route">> | null,
  status: ReadonlyArray<RouteStatusItem> | null,
  now: Date = new Date(),
): Set<string> | null {
  if (!vehicles && !status) return null;
  const active = new Set<string>();
  for (const v of vehicles ?? []) active.add(v.route);
  for (const s of status ?? []) if (routeStatusIsActive(s, now)) active.add(s.shortName);
  return active;
}

export function sameRouteSet(
  a: ReadonlySet<string> | null,
  b: ReadonlySet<string> | null,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const r of a) if (!b.has(r)) return false;
  return true;
}
