import { stopEligibleForNearMe } from "./borough";
import {
  ARRIVALS_NEAR_MILES,
  ARRIVALS_NEAREST_LIMIT,
  commuteDirectionLabel,
  commuteFromPosition,
} from "./arrivals";
import type { CommuteDirection } from "./favorites";
import { haversineMeters } from "./geo";
import { networkDirectionLabel } from "./network-direction";
import { isInRouteScope } from "./scope";
import { walkMinutesForDistance } from "./walking";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const METERS_PER_MILE = 1609.344;

export type NearbySimStopRow = {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  walkMinutes: number;
  distanceMeters: number;
  directionLabel: string;
  /** Other MTA stop ids at the same curb (MTA splits one sign into several ids). */
  mergedStopIds?: string[];
  /** Every id at this curb, with the original MTA name (host first). */
  memberStops?: CurbMemberStop[];
};

export type CurbMemberStop = {
  stopId: string;
  name: string;
};

/** Stops this close together may be one physical stop for the rider. */
export const SAME_CURB_METERS = 40;

export function scopedSimStopIds(bundle: GtfsScheduleBundle): Set<string> {
  const ids = new Set<string>();
  const byRoute = bundle.routeDirectionStops ?? {};
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    for (const list of Object.values(byRoute[route] ?? {})) {
      for (const stopId of list ?? []) ids.add(stopId);
    }
  }
  return ids;
}

/** GTFS direction_ids each SIM stop serves (0 = To Manhattan, 1 = To Staten Island). */
export function simStopDirectionIds(
  bundle: GtfsScheduleBundle,
): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  const byRoute = bundle.routeDirectionStops ?? {};
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    for (const [dir, list] of Object.entries(byRoute[route] ?? {})) {
      const directionId = Number(dir);
      if (!Number.isFinite(directionId)) continue;
      for (const stopId of list ?? []) {
        const set = map.get(stopId) ?? new Set<number>();
        set.add(directionId);
        map.set(stopId, set);
      }
    }
  }
  return map;
}

/** Normalized primary street: the text before "/" (e.g. "BROADWAY"). */
export function primaryStreetKey(name: string): string {
  const primary = (name.split("/")[0] ?? name).trim();
  return primary.toUpperCase().replace(/\s+/g, " ");
}

function crossStreetRaw(name: string): string {
  const cut = name.indexOf("/");
  return cut < 0 ? "" : name.slice(cut + 1).trim();
}

function normalizeLabel(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, " ");
}

/** North-to-south on a N-S street, west-to-east on an E-W street. */
export function sortAlongStreet<T extends { lat: number; lon: number }>(
  points: T[],
): T[] {
  if (points.length < 2) return [...points];
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const dLat = Math.max(...lats) - Math.min(...lats);
  const meanLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const dLon =
    (Math.max(...lons) - Math.min(...lons)) *
    Math.cos((meanLat * Math.PI) / 180);
  if (dLat >= dLon) {
    return [...points].sort((a, b) => b.lat - a.lat);
  }
  return [...points].sort((a, b) => a.lon - b.lon);
}

function joinCrossStreets(crosses: string[]): string {
  const parts = crosses.map((c) => c.trim().split(/\s+/).filter(Boolean));
  const last = parts[0]?.at(-1);
  const shareSuffix =
    Boolean(last) &&
    parts.every(
      (p) =>
        p.length >= 2 && p.at(-1)!.toUpperCase() === last!.toUpperCase(),
    );
  if (shareSuffix) {
    const heads = parts.map((p) => p.slice(0, -1).join(" "));
    return `${heads.join(" & ")} ${parts[0]!.at(-1)}`;
  }
  return crosses.join(" & ");
}

type NamedPoint = { name: string; lat: number; lon: number };

/**
 * Shared card name for merged curb ids. Identical MTA names stay as-is.
 * Different cross streets become "BROADWAY/WORTH & THOMAS ST" (ordered along the street).
 */
export function combinedCurbName(members: NamedPoint[]): string {
  if (members.length === 0) return "";
  const unique = new Set(members.map((m) => normalizeLabel(m.name)));
  if (unique.size <= 1) return members[0]!.name;

  const primary = (members[0]!.name.split("/")[0] ?? members[0]!.name).trim();
  const ordered = sortAlongStreet(members);
  const crosses: string[] = [];
  const seen = new Set<string>();
  for (const member of ordered) {
    const raw = crossStreetRaw(member.name);
    const key = normalizeLabel(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    crosses.push(raw.replace(/\s+/g, " ").trim());
  }
  if (crosses.length <= 1) {
    return crosses.length === 1 ? `${primary}/${crosses[0]}` : members[0]!.name;
  }
  return `${primary}/${joinCrossStreets(crosses)}`;
}

function intersectSets(a: Set<number>, b: Set<number>): Set<number> {
  const out = new Set<number>();
  for (const value of a) if (b.has(value)) out.add(value);
  return out;
}

function directionsFor(
  stopId: string,
  directionsByStopId: Map<string, Set<number>>,
): Set<number> {
  return directionsByStopId.get(stopId) ?? new Set();
}

export function findNearbySimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  nearMiles: number | null = ARRIVALS_NEAR_MILES,
  limit: number = ARRIVALS_NEAREST_LIMIT,
): { commute: CommuteDirection; stops: NearbySimStopRow[] } {
  const commute = commuteFromPosition(lat, lon);
  const maxMeters =
    nearMiles === null ? Number.POSITIVE_INFINITY : nearMiles * METERS_PER_MILE;
  const results = collectSimStops(bundle, lat, lon, commute, maxMeters);
  const stops =
    nearMiles === null ? results.slice(0, Math.max(1, limit)) : results;
  return { commute, stops };
}

/** How many stops to show when nothing is within the normal Arrivals range. */
export const ARRIVALS_FALLBACK_STOP_COUNT = 3;

/**
 * Stops within the normal range, or, if there are none, the nearest few at any distance
 * (`beyondRange` is true then).
 */
export function findNearbyOrNearestSimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  count: number = ARRIVALS_FALLBACK_STOP_COUNT,
): { commute: CommuteDirection; stops: NearbySimStopRow[]; beyondRange: boolean } {
  const near = findNearbySimStops(bundle, lat, lon);
  if (near.stops.length) return { ...near, beyondRange: false };
  const stops = collectSimStops(bundle, lat, lon, near.commute, Infinity).slice(
    0,
    count,
  );
  return { commute: near.commute, stops, beyondRange: stops.length > 0 };
}

function collectSimStops(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  commute: CommuteDirection,
  maxMeters: number,
): NearbySimStopRow[] {
  const directionLabel = commuteDirectionLabel(commute);
  const eligibleIds = scopedSimStopIds(bundle);
  const catalog = bundle.stops ?? {};
  const results: NearbySimStopRow[] = [];

  for (const stopId of eligibleIds) {
    const stop = catalog[stopId];
    if (!stop) continue;
    if (!stopEligibleForNearMe(commute, stop.lat, stop.lon)) continue;
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (distanceMeters > maxMeters) continue;
    results.push({
      stopId,
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      walkMinutes: walkMinutesForDistance(distanceMeters),
      distanceMeters,
      directionLabel,
    });
  }

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return mergeSameCurbStops(results, {
    directionsByStopId: simStopDirectionIds(bundle),
  });
}

type CurbMember = NamedPoint & { stopId: string };
type MergeHost = NearbySimStopRow & { members: CurbMember[] };

function canMergeIntoHost(
  host: MergeHost,
  row: NearbySimStopRow,
  meters: number,
  directionsByStopId: Map<string, Set<number>>,
): boolean {
  if (haversineMeters(host.lat, host.lon, row.lat, row.lon) > meters) {
    return false;
  }
  if (primaryStreetKey(host.members[0]!.name) !== primaryStreetKey(row.name)) {
    return false;
  }
  let common = directionsFor(row.stopId, directionsByStopId);
  for (const member of host.members) {
    common = intersectSets(common, directionsFor(member.stopId, directionsByStopId));
    if (common.size === 0) return false;
  }
  return true;
}

/**
 * MTA often gives one curb several stop ids, one per route group (e.g. Broadway at
 * Worth/Thomas St: 404208 SIM1/3C/4…, 905216 SIM33C, 400163 SIM34). Fold each into the
 * nearest one so the rider sees one card with every line, but only when they share a
 * primary street and a GTFS direction and sit within `meters`.
 */
export function mergeSameCurbStops(
  sorted: NearbySimStopRow[],
  options: {
    meters?: number;
    directionsByStopId?: Map<string, Set<number>>;
  } = {},
): NearbySimStopRow[] {
  const meters = options.meters ?? SAME_CURB_METERS;
  const directionsByStopId = options.directionsByStopId ?? new Map();
  const out: MergeHost[] = [];
  for (const row of sorted) {
    const host = out.find((candidate) =>
      canMergeIntoHost(candidate, row, meters, directionsByStopId),
    );
    if (host) {
      host.members.push({
        stopId: row.stopId,
        name: row.name,
        lat: row.lat,
        lon: row.lon,
      });
      host.mergedStopIds = [...(host.mergedStopIds ?? []), row.stopId];
      host.name = combinedCurbName(host.members);
    } else {
      out.push({
        ...row,
        members: [
          {
            stopId: row.stopId,
            name: row.name,
            lat: row.lat,
            lon: row.lon,
          },
        ],
      });
    }
  }
  return out.map(({ members, ...row }) => ({
    ...row,
    memberStops:
      members.length > 1
        ? members.map(({ stopId, name }) => ({ stopId, name }))
        : undefined,
  }));
}

/** Other SIM stops the merge rule would fold with this one, including itself when grouped. */
export function curbMembersForStop(
  bundle: GtfsScheduleBundle,
  stopId: string,
): CurbMemberStop[] {
  const { groups } = listSameCurbMergeGroups(bundle);
  const matches = groups.filter((group) => group.stopIds.includes(stopId));
  if (!matches.length) return [];
  const catalog = bundle.stops ?? {};
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const group of matches) {
    for (const id of group.stopIds) {
      if (seen.has(id) || !catalog[id]) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids.map((id) => ({ stopId: id, name: catalog[id]!.name }));
}

export type SameCurbMergeGroup = {
  directionId: 0 | 1;
  directionLabel: string;
  stopIds: string[];
  names: string[];
  mergedName: string;
  minDistanceMeters: number;
  maxDistanceMeters: number;
  flagged: boolean;
  flagReason?: string;
};

function pairwiseDistances(
  ids: string[],
  catalog: NonNullable<GtfsScheduleBundle["stops"]>,
): number[] {
  const distances: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const a = catalog[ids[i]!];
    if (!a) continue;
    for (let j = i + 1; j < ids.length; j++) {
      const b = catalog[ids[j]!];
      if (!b) continue;
      distances.push(haversineMeters(a.lat, a.lon, b.lat, b.lon));
    }
  }
  return distances;
}

function uniqueCrossKeys(names: string[]): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const key = normalizeLabel(crossStreetRaw(name));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

function numberedCross(cross: string): number | null {
  const match = cross.match(/\b(\d+)\b/);
  return match ? Number(match[1]) : null;
}

function flagMergeGroup(
  names: string[],
  maxDistanceMeters: number,
): { flagged: boolean; flagReason?: string } {
  const crosses = uniqueCrossKeys(names);
  if (crosses.length >= 2) {
    const numbers = crosses.map(numberedCross);
    if (numbers.every((n) => n != null) && new Set(numbers).size > 1) {
      return {
        flagged: true,
        flagReason:
          "Different numbered cross streets — may be adjacent stops, not one curb",
      };
    }
    if (maxDistanceMeters >= 35) {
      return {
        flagged: true,
        flagReason:
          "Different named intersections 35 m or more apart — may be adjacent corners",
      };
    }
  }
  if (names.length >= 4) {
    return { flagged: true, flagReason: "Four or more stop ids in one group" };
  }
  return { flagged: false };
}

export type SameCurbNearMiss = {
  stopIdA: string;
  stopIdB: string;
  nameA: string;
  nameB: string;
  distanceMeters: number;
  directionId: 0 | 1;
  directionLabel: string;
  reason: string;
};

/**
 * Every SIM curb group the merge rule would combine, plus close pairs it refuses,
 * for a full-network audit.
 */
export function listSameCurbMergeGroups(bundle: GtfsScheduleBundle): {
  groups: SameCurbMergeGroup[];
  nearMisses: SameCurbNearMiss[];
} {
  const catalog = bundle.stops ?? {};
  const directionsByStopId = simStopDirectionIds(bundle);
  const groups: SameCurbMergeGroup[] = [];
  const nearMisses: SameCurbNearMiss[] = [];

  for (const directionId of [0, 1] as const) {
    const ids = [...directionsByStopId.entries()]
      .filter(([, dirs]) => dirs.has(directionId))
      .map(([id]) => id)
      .filter((id) => catalog[id])
      .sort();

    const parent = new Map<string, string>();
    const find = (id: string): string => {
      const p = parent.get(id) ?? id;
      if (p !== id) {
        const root = find(p);
        parent.set(id, root);
        return root;
      }
      return id;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };
    for (const id of ids) parent.set(id, id);

    for (let i = 0; i < ids.length; i++) {
      const a = ids[i]!;
      const sa = catalog[a]!;
      for (let j = i + 1; j < ids.length; j++) {
        const b = ids[j]!;
        const sb = catalog[b]!;
        const distance = haversineMeters(sa.lat, sa.lon, sb.lat, sb.lon);
        if (distance > 50) continue;
        const sameStreet = primaryStreetKey(sa.name) === primaryStreetKey(sb.name);
        if (distance <= SAME_CURB_METERS && sameStreet) {
          union(a, b);
        } else if (distance <= SAME_CURB_METERS && !sameStreet) {
          nearMisses.push({
            stopIdA: a,
            stopIdB: b,
            nameA: sa.name,
            nameB: sb.name,
            distanceMeters: distance,
            directionId,
            directionLabel: networkDirectionLabel(directionId),
            reason: `Different primary streets (${primaryStreetKey(sa.name)} vs ${primaryStreetKey(sb.name)})`,
          });
        } else if (
          distance > SAME_CURB_METERS &&
          distance <= 50 &&
          sameStreet
        ) {
          nearMisses.push({
            stopIdA: a,
            stopIdB: b,
            nameA: sa.name,
            nameB: sb.name,
            distanceMeters: distance,
            directionId,
            directionLabel: networkDirectionLabel(directionId),
            reason: "Same street and direction, but farther than 40 m",
          });
        }
      }
    }

    const buckets = new Map<string, string[]>();
    for (const id of ids) {
      const root = find(id);
      const list = buckets.get(root) ?? [];
      list.push(id);
      buckets.set(root, list);
    }

    for (const members of buckets.values()) {
      if (members.length < 2) continue;
      members.sort();
      const points = members.map((id) => ({
        stopId: id,
        name: catalog[id]!.name,
        lat: catalog[id]!.lat,
        lon: catalog[id]!.lon,
      }));
      const distances = pairwiseDistances(members, catalog);
      const minDistanceMeters = Math.min(...distances);
      const maxDistanceMeters = Math.max(...distances);
      const names = points.map((p) => p.name);
      const flag = flagMergeGroup(names, maxDistanceMeters);
      groups.push({
        directionId,
        directionLabel: networkDirectionLabel(directionId),
        stopIds: members,
        names,
        mergedName: combinedCurbName(points),
        minDistanceMeters,
        maxDistanceMeters,
        flagged: flag.flagged,
        flagReason: flag.flagReason,
      });
    }
  }

  groups.sort(
    (a, b) =>
      a.directionId - b.directionId ||
      a.mergedName.localeCompare(b.mergedName) ||
      a.stopIds[0]!.localeCompare(b.stopIds[0]!),
  );
  nearMisses.sort(
    (a, b) =>
      a.distanceMeters - b.distanceMeters ||
      a.directionId - b.directionId ||
      a.stopIdA.localeCompare(b.stopIdA),
  );
  return { groups, nearMisses };
}
