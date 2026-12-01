import type { StopArrival } from "../mta/types";

export function nextWaitMinutesForRoute(
  arrivals: StopArrival[],
  routeShortName: string,
): number | null {
  const want = routeShortName.toUpperCase();
  let best: number | null = null;
  for (const row of arrivals) {
    if (row.routeShortName?.toUpperCase() !== want) continue;
    const m = row.minutesAway;
    if (m === null || m === undefined) continue;
    if (best === null || m < best) best = m;
  }
  return best;
}