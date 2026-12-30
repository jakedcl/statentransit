import { agencyCachePrefix, scheduleDeparturesCacheKey } from "../upstream/cache-keys";
import { PATH_AGENCY_ID } from "../path/path-schedule";
import { NYCFERRY_AGENCY_ID } from "./nyc-ferry-schedule";
import { SIFERRY_AGENCY_ID } from "./siferry-schedule";

export const SIFERRY_DEPARTURES_TTL_SECONDS = 60;
export const PATH_DEPARTURES_TTL_SECONDS = 60;
export const NYCFERRY_DEPARTURES_TTL_SECONDS = 25;
export const NYCFERRY_RT_TTL_SECONDS = 25;
export const NYCFERRY_RT_STALE_SECONDS = 300;

export function siferryDeparturesCacheKey(input: {
  stopId: string;
  limit: number;
  destinationStopId: string;
  atBucket: string;
}): string {
  return scheduleDeparturesCacheKey(SIFERRY_AGENCY_ID, input);
}

export function nycferryDeparturesCacheKey(input: {
  stopId: string;
  limit: number;
  destinationStopId: string;
  atBucket: string;
  live: boolean;
}): string {
  const base = scheduleDeparturesCacheKey(NYCFERRY_AGENCY_ID, input);
  return `${base}&live=${input.live ? "1" : "0"}`;
}

export function nycferryRtCacheKey(
  kind: "tripupdate" | "vehicleposition" | "alert",
): string {
  return `${agencyCachePrefix(NYCFERRY_AGENCY_ID)}/rt/${kind}`;
}

export function pathDeparturesCacheKey(input: {
  stopId: string;
  limit: number;
  destinationStopId: string;
  headsign: string;
  atBucket: string;
}): string {
  const base = scheduleDeparturesCacheKey(PATH_AGENCY_ID, input);
  return `${base}&headsign=${encodeURIComponent(input.headsign)}`;
}

/** Minute bucket so next-N stays aligned with the clock without a long stale window. */
export function siferryDeparturesAtBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / 60_000) * 60_000).toISOString();
}

export function pathDeparturesAtBucket(at: Date): string {
  return siferryDeparturesAtBucket(at);
}

/** 25-second bucket matching the NYC Ferry RT TTL. */
export function nycferryDeparturesAtBucket(at: Date): string {
  return new Date(Math.floor(at.getTime() / 25_000) * 25_000).toISOString();
}
