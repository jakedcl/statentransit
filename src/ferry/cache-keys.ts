import { getAgency } from "../../config/agencies";
import { agencyCachePrefix } from "../mta/api-cache-keys";

export const SIFERRY_DEPARTURES_TTL_SECONDS = 60;

const SIFERRY_AGENCY_ID = getAgency("nyc-dot-siferry").id;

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
  return `${agencyCachePrefix(SIFERRY_AGENCY_ID)}/schedule/departures?${params}`;
}

/** Minute bucket so next-N stays aligned with the clock without a long stale window. */
export function siferryDeparturesAtBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / 60_000) * 60_000).toISOString();
}
