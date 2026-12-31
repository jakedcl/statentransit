import { canBoard, daysBetween, meters, runs } from "@planner";
import type { Call, Departure, LiveAdapter, LiveRun, Net, Pattern, Run, Trip } from "@planner";
import { normalizeTripId } from "@config/arrival-identity";
import type { LiveFerryPayload, LiveFerryTrip } from "./api";
import type { StopArrival, StopMonitoringPayload } from "./types";

const MATCH_MS = 3 * 60_000;
const BUS_MAX_LATE_MIN = 90;
const MINUTE = 60_000;

export type PlanLiveIndex = {
  fetchedAt: number;
  stops: Record<string, StopMonitoringPayload | null>;
};

type LiveBus = {
  stopId: string;
  key: string;
  tripId: string | null;
  route: string;
  dir: 0 | 1 | null;
  at: number;
  vehicleRef: string | null;
};

type ScheduledCall = {
  tripId: string | null;
  route: string;
  dir: 0 | 1 | null;
  at: number;
};

function busKey(row: StopArrival): string {
  const vehicle = row.vehicleRef?.trim();
  if (vehicle) return `vehicle:${vehicle}`;
  const trip = normalizeTripId(row.tripId);
  if (trip) return `trip:${trip}`;
  return `row:${row.routeShortName}:${row.directionId ?? "x"}:${row.expectedArrivalTime ?? row.aimedArrivalTime ?? ""}`;
}

function liveTime(row: StopArrival): number | null {
  const iso = row.expectedArrivalTime ?? row.aimedArrivalTime;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function dirOf(pattern: Pattern): 0 | 1 | null {
  if (pattern.dir === "0" || pattern.dir === "1") return Number(pattern.dir) as 0 | 1;
  return null;
}

function routeShort(net: Net, pattern: Pattern): string {
  return net.routes.get(pattern.route)?.short ?? pattern.route;
}

function sameRouteDir(
  route: string,
  dir: 0 | 1 | null,
  otherRoute: string,
  otherDir: 0 | 1 | null,
): boolean {
  if (route !== otherRoute) return false;
  if (dir != null && otherDir != null && dir !== otherDir) return false;
  return true;
}

function scheduledCallsAt(
  net: Net,
  timeZone: string,
  stopId: string,
  from: number,
  to: number,
): ScheduledCall[] {
  const out: ScheduledCall[] = [];
  const lookback = from - BUS_MAX_LATE_MIN * MINUTE;
  const days = daysBetween(net, lookback, to, timeZone);
  for (const { pattern, index } of net.calls.get(stopId) ?? []) {
    if (!canBoard(pattern, index)) continue;
    const route = routeShort(net, pattern);
    const dir = dirOf(pattern);
    for (const run of runs(net, pattern, index, days, lookback, to)) {
      out.push({
        tripId: normalizeTripId(run.id),
        route,
        dir,
        at: run.start + run.profile[index] * MINUTE,
      });
    }
  }
  return out;
}

function matchesScheduled(bus: LiveBus, scheduled: ScheduledCall[]): boolean {
  for (const row of scheduled) {
    if (bus.tripId && row.tripId && bus.tripId === row.tripId) return true;
    if (bus.tripId && row.tripId && bus.tripId !== row.tripId) continue;
    if (!sameRouteDir(bus.route, bus.dir, row.route, row.dir)) continue;
    if (Math.abs(bus.at - row.at) <= MATCH_MS) return true;
  }
  return false;
}

/** SIM live adapter. Only `live` rows count; stale and not_monitored stay scheduled. */
export function createSimLiveAdapter(
  net: Net,
  index: PlanLiveIndex | null,
  timeZone = "America/New_York",
): LiveAdapter | null {
  if (!index) return null;

  const buses: LiveBus[] = [];
  const canceled = new Map<string, Set<string>>();
  for (const [stopId, payload] of Object.entries(index.stops)) {
    if (!payload) continue;
    const ids = new Set(
      (payload.canceledTripIds ?? [])
        .map((id) => normalizeTripId(id))
        .filter((id): id is string => Boolean(id)),
    );
    canceled.set(stopId, ids);
    for (const row of payload.arrivals) {
      if (row.trackingState !== "live") continue;
      const tripId = normalizeTripId(row.tripId);
      if (tripId && ids.has(tripId)) continue;
      const at = liveTime(row);
      if (at == null) continue;
      buses.push({
        stopId,
        key: busKey(row),
        tripId,
        route: row.routeShortName,
        dir: row.directionId ?? null,
        at,
        vehicleRef: row.vehicleRef,
      });
    }
  }

  const usedBuses = new Set<string>();
  const usedTrips = new Set<string>();

  const busesAt = (stopId: string) =>
    buses.filter((bus) => bus.stopId === stopId && !usedBuses.has(bus.key));

  const claim = (bus: LiveBus, tripId: string | undefined) => {
    usedBuses.add(bus.key);
    const trip = tripId ? normalizeTripId(tripId) : bus.tripId;
    if (trip) usedTrips.add(`${bus.stopId}:${trip}`);
  };

  return {
    maxLate(mode) {
      return mode === "bus" ? BUS_MAX_LATE_MIN : 0;
    },

    run(run: Run, pattern: Pattern, stopIndex: number, planned: number): LiveRun | null {
      const stopId = pattern.stops[stopIndex];
      if (!stopId) return null;
      const tripId = normalizeTripId(run.id);
      if (tripId && canceled.get(stopId)?.has(tripId)) {
        return { at: planned, live: false, canceled: true };
      }
      if (tripId && usedTrips.has(`${stopId}:${tripId}`)) return null;

      const route = routeShort(net, pattern);
      const dir = dirOf(pattern);
      const candidates = busesAt(stopId).filter((bus) =>
        sameRouteDir(bus.route, bus.dir, route, dir),
      );

      let match: LiveBus | undefined;
      if (tripId) match = candidates.find((bus) => bus.tripId === tripId);
      if (!match) {
        let bestDelta = MATCH_MS + 1;
        for (const bus of candidates) {
          if (bus.tripId && tripId && bus.tripId !== tripId) continue;
          const delta = Math.abs(bus.at - planned);
          if (delta <= MATCH_MS && delta < bestDelta) {
            match = bus;
            bestDelta = delta;
          }
        }
      }
      if (!match) return null;
      claim(match, run.id);
      return {
        at: match.at,
        live: true,
        late: Math.round((match.at - planned) / MINUTE),
        ref: match.vehicleRef ?? undefined,
      };
    },

    extra(stopId: string, calls: Call[], from: number, to: number) {
      const departures: Departure[] = [];
      const scheduled = scheduledCallsAt(net, timeZone, stopId, from, to);
      for (const bus of busesAt(stopId)) {
        if (bus.tripId && canceled.get(stopId)?.has(bus.tripId)) continue;
        if (bus.at < from || bus.at > to) continue;
        if (matchesScheduled(bus, scheduled)) continue;
        const candidates = calls.filter(({ pattern, index }) => {
          if (!canBoard(pattern, index)) return false;
          return sameRouteDir(bus.route, bus.dir, routeShort(net, pattern), dirOf(pattern));
        });
        if (!candidates.length) continue;
        const dropOffs = new Set(
          candidates.map(({ pattern }) => pattern.stops[pattern.stops.length - 1]),
        );
        if (dropOffs.size !== 1) continue;
        const chosen = candidates[0]!;
        const route = net.routes.get(chosen.pattern.route);
        if (!route) continue;
        claim(bus, bus.tripId ?? undefined);
        departures.push({
          key: `live:${bus.key}`,
          route,
          pattern: chosen.pattern,
          index: chosen.index,
          at: bus.at,
          live: true,
          profile: chosen.pattern.profiles[0] ?? [],
          ref: bus.vehicleRef ?? undefined,
        });
      }
      return { departures };
    },
  };
}

export function liveIndexAgeMs(index: PlanLiveIndex, now: number): number {
  return now - index.fetchedAt;
}

const FERRY_MAX_LATE_MIN = 90;
const FERRY_MATCH_MS = 15 * 60_000;
const FERRY_ID_GAP_MS = 5 * 60_000;
/** Straight-line meters. A NYC Ferry landing this close is within reach of the trip. */
export const FERRY_REACH_M = 1500;

type FerryMatch = {
  trip: LiveFerryTrip;
  offset: number;
};

function nycFerryPattern(pattern: Pattern): boolean {
  return pattern.route.startsWith("nycf:");
}

function firstTimedStop(trip: LiveFerryTrip): { index: number; at: number } | null {
  for (let index = 0; index < trip.stops.length; index += 1) {
    const stop = trip.stops[index]!;
    if (stop[2] === 1) continue;
    if (!Number.isFinite(stop[1]) || stop[1] <= 0) continue;
    return { index, at: stop[1] };
  }
  return null;
}

function sliceOffset(pattern: Pattern, ids: string[]): number {
  if (!ids.length || ids.length > pattern.stops.length) return -1;
  for (let offset = 0; offset <= pattern.stops.length - ids.length; offset += 1) {
    if (ids.every((id, i) => pattern.stops[offset + i] === id)) return offset;
  }
  return -1;
}

/** Match live boats to scheduled runs. Trip id wins; otherwise stops and time. */
export function matchFerryTrips(
  net: Net,
  trips: LiveFerryTrip[],
  now: number,
  timeZone: string,
): Map<string, FerryMatch> {
  const patterns = net.patterns.filter((pattern) => nycFerryPattern(pattern));
  const days = daysBetween(net, now - 12 * 60 * MINUTE, now + 24 * 60 * MINUTE, timeZone);
  const pairs: {
    key: string;
    gap: number;
    trip: LiveFerryTrip;
    offset: number;
    sameId: boolean;
  }[] = [];

  for (const trip of trips) {
    const ids = trip.stops.map((stop) => stop[0]);
    const first = firstTimedStop(trip);
    if (!ids.length) {
      if (!trip.canceled) continue;
      for (const pattern of patterns) {
        for (const run of runs(
          net,
          pattern,
          0,
          days,
          now - FERRY_MAX_LATE_MIN * MINUTE,
          now + 12 * 60 * MINUTE,
        )) {
          if (run.id !== trip.id) continue;
          pairs.push({ key: run.key, gap: 0, trip, offset: 0, sameId: true });
        }
      }
      continue;
    }
    for (const pattern of patterns) {
      const offset = sliceOffset(pattern, ids);
      if (offset < 0) continue;
      const anchor = first ?? { index: 0, at: now };
      const stopIndex = offset + anchor.index;
      const from = first ? first.at - FERRY_MAX_LATE_MIN * MINUTE : now - FERRY_MAX_LATE_MIN * MINUTE;
      const to = first ? first.at + FERRY_MATCH_MS : now + 12 * 60 * MINUTE;
      for (const run of runs(net, pattern, stopIndex, days, from, to)) {
        const planned = run.start + run.profile[stopIndex] * MINUTE;
        pairs.push({
          key: run.key,
          gap: first ? Math.abs(planned - first.at) : 0,
          trip,
          offset,
          sameId: run.id === trip.id,
        });
      }
    }
  }

  const exact = pairs.filter((pair) => pair.sameId).sort((a, b) => a.gap - b.gap);
  const idsHold = exact.length > 0 && exact[Math.floor((exact.length - 1) / 2)]!.gap <= FERRY_ID_GAP_MS;
  const list = (idsHold ? exact : pairs.filter((pair) => pair.gap <= FERRY_MATCH_MS))
    .sort((a, b) => a.gap - b.gap);
  const usedTrips = new Set<string>();
  const usedKeys = new Set<string>();
  const matched = new Map<string, FerryMatch>();
  for (const pair of list) {
    if (usedTrips.has(pair.trip.id) || usedKeys.has(pair.key)) continue;
    usedTrips.add(pair.trip.id);
    usedKeys.add(pair.key);
    matched.set(pair.key, { trip: pair.trip, offset: pair.offset });
  }
  return matched;
}

function skippedAt(match: FerryMatch, index: number): boolean {
  const liveIndex = index - match.offset;
  if (liveIndex < 0 || liveIndex >= match.trip.stops.length) return false;
  return match.trip.stops[liveIndex]?.[2] === 1;
}

/** NYC Ferry live adapter. Boats never leave before the posted time. */
export function createFerryLiveAdapter(
  net: Net,
  feed: LiveFerryPayload | null,
  timeZone = "America/New_York",
): LiveAdapter | null {
  if (!feed || !feed.trips) return null;
  const matched = matchFerryTrips(net, feed.trips, feed.at, timeZone);

  return {
    maxLate(mode) {
      return mode === "ferry" ? FERRY_MAX_LATE_MIN : 0;
    },
    run(run: Run, pattern: Pattern, index: number, planned: number) {
      if (!nycFerryPattern(pattern)) return null;
      const match = matched.get(run.key);
      if (!match) return null;
      if (match.trip.canceled || skippedAt(match, index)) {
        return { at: planned, live: false, canceled: true };
      }
      const times = new Map<number, number>();
      match.trip.stops.forEach((stop, liveIndex) => {
        if (stop[2] === 1) return;
        const patternIndex = match.offset + liveIndex;
        const posted = run.start + run.profile[patternIndex] * MINUTE;
        times.set(patternIndex, Math.max(stop[1], posted));
      });
      const predicted = times.get(index);
      const at = Math.max(predicted ?? planned, planned);
      return {
        at,
        live: predicted != null,
        times,
        late: Math.round((at - planned) / MINUTE),
        ref: match.trip.boat,
      };
    },
  };
}

/** True when a NYC Ferry landing is within walking reach of either end. */
export function nycFerryWithinReach(
  net: Net,
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): boolean {
  for (const stop of net.stops.values()) {
    if (!stop.id.startsWith("nycf:")) continue;
    if (meters(from, stop) <= FERRY_REACH_M || meters(to, stop) <= FERRY_REACH_M) return true;
  }
  return false;
}

/** Drop ferry trips that would board or exit at a skipped stop. */
export function dropSkippedFerryExits(
  trips: Trip[],
  net: Net,
  feed: LiveFerryPayload | null,
  timeZone = "America/New_York",
): Trip[] {
  if (!feed?.trips) return trips;
  const matched = matchFerryTrips(net, feed.trips, feed.at, timeZone);
  return trips.filter((trip) =>
    trip.legs.every((leg) => {
      if (!nycFerryPattern(leg.departure.pattern)) return true;
      const match = matched.get(leg.departure.key);
      if (!match) return true;
      return !skippedAt(match, leg.exit);
    }),
  );
}

/** SIM and NYC Ferry live times together. Either side may be missing. */
export function createPlanLiveAdapter(
  net: Net,
  sim: PlanLiveIndex | null,
  ferry: LiveFerryPayload | null,
  timeZone = "America/New_York",
): LiveAdapter | null {
  const bus = createSimLiveAdapter(net, sim, timeZone);
  const boat = createFerryLiveAdapter(net, ferry, timeZone);
  if (!bus && !boat) return null;
  if (!boat) return bus;
  if (!bus) return boat;
  return {
    maxLate(mode) {
      return Math.max(bus.maxLate?.(mode) ?? 0, boat.maxLate?.(mode) ?? 0);
    },
    run(run, pattern, index, planned) {
      if (nycFerryPattern(pattern)) return boat.run?.(run, pattern, index, planned) ?? null;
      return bus.run?.(run, pattern, index, planned) ?? null;
    },
    extra(stopId, calls, from, to) {
      return bus.extra?.(stopId, calls, from, to) ?? { departures: [] };
    },
  };
}
