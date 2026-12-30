/** Self-contained SI Ferry schedule cache keys (per-agency MTA key split is not on main yet). */

export const SIFERRY_DEPARTURES_TTL_SECONDS = 60;

export function siferryDeparturesCacheKey(input: {
  stopId: string;
  limit: number;
  destinationStopId: string;
  atBucket: string;
}): string {
  const params = new URLSearchParams({
    stopId: input.stopId,
    limit: String(input.limit),
    dest: input.destinationStopId,
    at: input.atBucket,
  });
  return `https://statentransit.internal/schedule/siferry/departures?${params}`;
}

/** Minute bucket so next-N stays aligned with the clock without a long stale window. */
export function siferryDeparturesAtBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / 60_000) * 60_000).toISOString();
}
