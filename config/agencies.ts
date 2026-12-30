/**
 * Central registry for all transit agencies SimBus may ingest.
 * Feature flags (`enabled`) gate user-visible phases; disabled agencies are registered for IDs and types only.
 */

export type TransitMode = "bus" | "ferry" | "rail";

export type AgencyFeedRt = {
  vehiclePositions?: string;
  tripUpdates?: string;
  alerts?: string;
};

export type AgencyDef = {
  /** Stable slug, e.g. `mta-nyct-sim`. */
  id: string;
  /** Rider-facing short label (SIM, SI Ferry, …). */
  shortName: string;
  /** Rider-facing full name for `/api/agencies`. */
  name: string;
  mode: TransitMode;
  feedStaticUrl: string;
  feedRt?: AgencyFeedRt;
  /**
   * Prefix on SIRI / monitoring LineRef before the route short name
   * (e.g. `MTA NYCT_` → `MTA NYCT_SIM3C`, or `SIF` for Staten Island Ferry route id).
   */
  lineRefPrefix: string;
  /**
   * GTFS `route_short_name` scope prefix for in-product filtering (SIM express today).
   */
  routeShortPrefix: string;
  /**
   * Global stop id prefix including trailing colon (`mta:`, `sif:`).
   * MTA SIM keeps bare numeric stop ids in APIs until multimodal stop endpoints ship.
   */
  stopIdPrefix: string;
  /** SIRI OperatorRef / agency id string used on vehicle monitoring feeds. */
  siriAgencyRef?: string;
  defaultFareNote?: string;
  /** Data-source credit for this agency's times. */
  attribution: string;
  /**
   * Per-IP live upstream budget. Each agency has its own bucket keyed by `id`,
   * so ferry traffic cannot consume the MTA quota.
   */
  liveRateLimitPerMinute: number;
  /** Per-IP nearby/place-label budget, also keyed by `id`. */
  nearbyRateLimitPerMinute: number;
  enabled: boolean;
};

export const DEFAULT_AGENCY_ID = "mta-nyct-sim" as const;

const AGENCIES: AgencyDef[] = [
  {
    id: DEFAULT_AGENCY_ID,
    shortName: "SIM",
    name: "MTA Staten Island",
    mode: "bus",
    feedStaticUrl: "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip",
    lineRefPrefix: "MTA NYCT_",
    routeShortPrefix: "SIM",
    stopIdPrefix: "mta:",
    siriAgencyRef: "MTA NYCT",
    attribution: "MTA Bus Time",
    liveRateLimitPerMinute: 180,
    nearbyRateLimitPerMinute: 60,
    enabled: true,
  },
  {
    id: "nyc-dot-siferry",
    shortName: "SI Ferry",
    name: "Staten Island Ferry",
    mode: "ferry",
    feedStaticUrl: "https://www.nyc.gov/html/dot/downloads/misc/siferry-gtfs.zip",
    lineRefPrefix: "SIF",
    routeShortPrefix: "SIF",
    stopIdPrefix: "sif:",
    defaultFareNote: "Free",
    attribution: "NYC DOT",
    liveRateLimitPerMinute: 60,
    nearbyRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "nyc-ferry",
    shortName: "NYC Ferry",
    name: "NYC Ferry",
    mode: "ferry",
    feedStaticUrl: "http://nycferry.connexionz.net/rtt/public/resource/gtfs.zip",
    feedRt: {
      vehiclePositions:
        "http://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/vehicleposition",
      tripUpdates:
        "http://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/tripupdate",
      alerts: "http://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/alert",
    },
    lineRefPrefix: "NYC_FERRY_",
    routeShortPrefix: "SG",
    stopIdPrefix: "nycf:",
    attribution: "NYC Ferry",
    liveRateLimitPerMinute: 60,
    nearbyRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "path",
    shortName: "PATH",
    name: "PATH",
    mode: "rail",
    feedStaticUrl: "https://www.panynj.gov/content/dam/path/gtfs/PATH_GTFS.zip",
    lineRefPrefix: "PATH_",
    routeShortPrefix: "PATH",
    stopIdPrefix: "path:",
    attribution: "Port Authority of NY & NJ",
    liveRateLimitPerMinute: 60,
    nearbyRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "njt-rail",
    shortName: "NJT",
    name: "NJ Transit",
    mode: "rail",
    feedStaticUrl: "",
    lineRefPrefix: "NJT_",
    routeShortPrefix: "NJT",
    stopIdPrefix: "njt:",
    attribution: "NJ TRANSIT",
    liveRateLimitPerMinute: 60,
    nearbyRateLimitPerMinute: 60,
    enabled: false,
  },
];

const byId = new Map(AGENCIES.map((a) => [a.id, a]));
const byStopPrefix = new Map(AGENCIES.map((a) => [a.stopIdPrefix, a]));

export function listAgencyDefs(): readonly AgencyDef[] {
  return AGENCIES;
}

export function getAgency(agencyId: string): AgencyDef {
  const agency = byId.get(agencyId);
  if (!agency) {
    throw new Error(`Unknown agency id: ${agencyId}`);
  }
  return agency;
}

export function tryGetAgency(agencyId: string): AgencyDef | undefined {
  return byId.get(agencyId);
}

export function getDefaultAgency(): AgencyDef {
  return getAgency(DEFAULT_AGENCY_ID);
}

export function getAgencyByStopIdPrefix(prefix: string): AgencyDef | undefined {
  return byStopPrefix.get(prefix);
}

export function listEnabledAgencies(): AgencyDef[] {
  return AGENCIES.filter((a) => a.enabled);
}