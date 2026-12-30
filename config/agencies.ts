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
  /** Data-source credit for this agency (shown with enabled-agency listings). */
  attribution: string;
  defaultFareNote?: string;
  /**
   * Per-IP live-upstream budget (cost units per minute). Each `agency.id` gets its
   * own rate-limit bucket so one feed cannot exhaust another.
   */
  liveRateLimitPerMinute: number;
  enabled: boolean;
};

/** Public `/api/agencies` row: registry fields only, no feed URLs or secrets. */
export type PublicAgency = {
  id: string;
  name: string;
  mode: TransitMode;
  attribution: string;
  fareNote: string | null;
};

export const DEFAULT_AGENCY_ID = "mta-nyct-sim" as const;

const AGENCIES: AgencyDef[] = [
  {
    id: DEFAULT_AGENCY_ID,
    shortName: "SIM",
    mode: "bus",
    feedStaticUrl: "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip",
    lineRefPrefix: "MTA NYCT_",
    routeShortPrefix: "SIM",
    stopIdPrefix: "mta:",
    siriAgencyRef: "MTA NYCT",
    attribution: "MTA Bus Time",
    liveRateLimitPerMinute: 180,
    enabled: true,
  },
  {
    id: "nyc-dot-siferry",
    shortName: "SI Ferry",
    mode: "ferry",
    feedStaticUrl: "https://www.nyc.gov/html/dot/downloads/misc/siferry-gtfs.zip",
    lineRefPrefix: "SIF",
    routeShortPrefix: "SIF",
    stopIdPrefix: "sif:",
    attribution: "NYC DOT",
    defaultFareNote: "Free",
    liveRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "nyc-ferry",
    shortName: "NYC Ferry",
    mode: "ferry",
    feedStaticUrl: "https://nycferry.connexionz.net/rtt/public/resource/gtfs.zip",
    feedRt: {
      vehiclePositions:
        "https://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/vehicleposition",
      tripUpdates:
        "https://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/tripupdate",
      alerts:
        "https://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/alert",
    },
    lineRefPrefix: "NYC_FERRY_",
    routeShortPrefix: "SG",
    stopIdPrefix: "nycf:",
    attribution: "NYC Ferry",
    defaultFareNote: "$5.00",
    liveRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "path",
    shortName: "PATH",
    mode: "rail",
    feedStaticUrl: "https://www.panynj.gov/content/dam/path/gtfs/PATH_GTFS.zip",
    lineRefPrefix: "PATH_",
    routeShortPrefix: "PATH",
    stopIdPrefix: "path:",
    attribution: "Port Authority of NY & NJ",
    liveRateLimitPerMinute: 60,
    enabled: false,
  },
  {
    id: "njt-rail",
    shortName: "NJT",
    mode: "rail",
    feedStaticUrl: "",
    lineRefPrefix: "NJT_",
    routeShortPrefix: "NJT",
    stopIdPrefix: "njt:",
    attribution: "NJ TRANSIT",
    liveRateLimitPerMinute: 60,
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

export function toPublicAgency(agency: AgencyDef): PublicAgency {
  return {
    id: agency.id,
    name: agency.shortName,
    mode: agency.mode,
    attribution: agency.attribution,
    fareNote: agency.defaultFareNote ?? null,
  };
}

export function listEnabledPublicAgencies(): PublicAgency[] {
  return listEnabledAgencies().map(toPublicAgency);
}