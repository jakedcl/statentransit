import { canBoard, daysBetween, runs } from "@planner";
import type { Call, Departure, LiveAdapter, LiveRun, Net, Pattern, Run } from "@planner";
import { normalizeTripId } from "@config/arrival-identity";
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
