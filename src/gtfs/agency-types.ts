import {
  DEFAULT_AGENCY_ID,
  getAgency,
  getAgencyByStopIdPrefix,
  getDefaultAgency,
  type AgencyDef,
  type TransitMode,
} from "../../config/agencies.ts";

export type { AgencyDef, TransitMode };

export type ParsedStopId = {
  agencyId: string;
  localStopId: string;
};

const STOP_PREFIX_PATTERN = /^([a-z]{2,5}):(.+)$/i;

/**
 * Encode a feed-local stop id into the global namespaced form.
 * MTA SIM keeps bare numeric ids (legacy API shape); all other agencies use `prefix:local`.
 */
export function formatNamespacedStopId(agencyId: string, localStopId: string): string {
  const local = localStopId.trim();
  if (!local) return local;
  const agency = getAgency(agencyId);
  if (agency.id === DEFAULT_AGENCY_ID) {
    return local;
  }
  return `${agency.stopIdPrefix}${local}`;
}

/**
 * Decode a global or legacy stop id into `{ agencyId, localStopId }`.
 * Unprefixed all-numeric ids map to MTA SIM; string ids like `stgeorge` require a prefix.
 */
export function parseNamespacedStopId(stopId: string): ParsedStopId {
  const raw = stopId.trim();
  if (!raw) {
    return { agencyId: DEFAULT_AGENCY_ID, localStopId: "" };
  }
  const m = STOP_PREFIX_PATTERN.exec(raw);
  if (m) {
    const prefix = `${m[1].toLowerCase()}:`;
    const agency = getAgencyByStopIdPrefix(prefix);
    if (!agency) {
      throw new Error(`Unknown stop id prefix in ${stopId}`);
    }
    return { agencyId: agency.id, localStopId: m[2] };
  }
  if (/^\d+$/.test(raw)) {
    return { agencyId: DEFAULT_AGENCY_ID, localStopId: raw };
  }
  throw new Error(
    `Ambiguous stop id ${stopId}: use a namespaced id (e.g. sif:stgeorge) for non-MTA stops`,
  );
}

export function tryParseNamespacedStopId(stopId: string): ParsedStopId | null {
  try {
    return parseNamespacedStopId(stopId);
  } catch {
    return null;
  }
}

/** True when two global ids cannot refer to the same physical stop across agencies. */
export function stopIdsCollide(a: string, b: string): boolean {
  if (a === b) return true;
  const pa = tryParseNamespacedStopId(a);
  const pb = tryParseNamespacedStopId(b);
  if (!pa || !pb) return false;
  return pa.agencyId === pb.agencyId && pa.localStopId === pb.localStopId;
}

export function defaultAgencyRouteShortPrefix(): string {
  return getDefaultAgency().routeShortPrefix;
}

export function isRouteInAgencyScope(
  routeShortName: string | null | undefined,
  agencyId: string = DEFAULT_AGENCY_ID,
): boolean {
  if (!routeShortName) return false;
  const prefix = getAgency(agencyId).routeShortPrefix;
  return routeShortName.trim().toUpperCase().startsWith(prefix);
}

export function formatLineRef(agencyId: string, routeShortName: string): string {
  const agency = getAgency(agencyId);
  const route = routeShortName.trim().toUpperCase();
  if (agency.lineRefPrefix.endsWith("_")) {
    return `${agency.lineRefPrefix}${route}`;
  }
  if (route === agency.routeShortPrefix.toUpperCase()) {
    return agency.lineRefPrefix;
  }
  return `${agency.lineRefPrefix}_${route}`;
}