import { scheduleDeparturesCacheKey } from "../upstream/cache-keys";
import { SIFERRY_AGENCY_ID } from "./siferry-schedule";

export const SIFERRY_DEPARTURES_TTL_SECONDS = 60;

export function siferryDeparturesCacheKey(input: {
  stopId: string;
  limit: number;
  destinationStopId: string;
  atBucket: string;
}): string {
  return scheduleDeparturesCacheKey(SIFERRY_AGENCY_ID, input);
}

/** Minute bucket so next-N stays aligned with the clock without a long stale window. */
export function siferryDeparturesAtBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / 60_000) * 60_000).toISOString();
}
