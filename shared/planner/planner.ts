import { meters } from "./geo.ts";
import { canExit } from "./net.ts";
import { arrivalAt } from "./schedule.ts";
import type {
  Departure,
  Departures,
  Leg,
  Net,
  Plan,
  PlannerConfig,
  Point,
  Trip,
  WalkTier,
} from "./types.ts";

const MINUTE = 60_000;

function walkTotal(t: Trip): number {
  return t.walkTo + t.transferWalk + t.walkFrom;
}

function betterTrip(trip: Trip, old: Trip | undefined): boolean {
  if (!old) return true;
  if (trip.arrive !== old.arrive) return trip.arrive < old.arrive;
  const walk = walkTotal(trip);
  const oldWalk = walkTotal(old);
  if (walk !== oldWalk) return walk < oldWalk;
  return trip.leave > old.leave;
}

function reachable(
  net: Net,
  p: Point,
  region: string,
  limits: Record<string, number>,
  walkMinutes: (m: number) => number,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of net.stops.values()) {
    if (s.region !== region) continue;
    const limit = limits[s.mode];
    if (limit === undefined) continue;
    const m = meters(p, s);
    if (m <= limit) out.set(s.id, walkMinutes(m));
  }
  return out;
}

function transfersFrom(net: Net, config: PlannerConfig) {
  const memo = new Map<string, { id: string; walk: number }[]>();
  return (id: string) => {
    let list = memo.get(id);
    if (!list) {
      const s = net.stops.get(id);
      list = [];
      if (s) {
        for (const t of net.stops.values()) {
          if (t.region !== s.region) continue;
          const m = meters(s, t);
          if (m <= config.transferMeters) {
            list.push({ id: t.id, walk: t.id === id ? 0 : config.walkMinutes(m) });
          }
        }
      }
      memo.set(id, list);
    }
    return list;
  };
}

function searchTier(
  net: Net,
  departures: Departures,
  config: PlannerConfig,
  from: Point,
  to: Point,
  at: number,
  tier: WalkTier,
): Trip[] {
  const fromRegion = config.regionOf(from);
  const toRegion = config.regionOf(to);
  const access = reachable(net, from, fromRegion, tier.access, config.walkMinutes);
  const egress = reachable(net, to, toRegion, tier.egress, config.walkMinutes);
  const transfers = transfersFrom(net, config);
  const best = new Map<string, Trip>();
  const memo = new Map<string, Departure[]>();
  const horizon = at + config.searchMinutes * 2 * MINUTE;
  const leaving = (stop: string) => {
    let list = memo.get(stop);
    if (!list) {
      list = [];
      for (const d of departures(stop, at, horizon)) if (!d.canceled) list.push(d);
      memo.set(stop, list);
    }
    return list;
  };
  const firstOf = (stop: string, after: number) => {
    const seen = new Map<number, Departure>();
    for (const d of leaving(stop)) if (d.at >= after && !seen.has(d.pattern.id)) seen.set(d.pattern.id, d);
    return [...seen.values()];
  };
  const keep = (trip: Trip) => {
    if (config.maxWalkTotalMinutes !== undefined && walkTotal(trip) > config.maxWalkTotalMinutes) return;
    const old = best.get(trip.id);
    if (betterTrip(trip, old)) best.set(trip.id, trip);
  };
  const label = (d: Departure) => config.routeLabel(d.route);

  for (const [startId, walkTo] of access) {
    const start = net.stops.get(startId);
    if (!start) continue;
    const boardWait = config.boardingMinutes(start.mode) * MINUTE;
    for (const d of firstOf(startId, at + walkTo * MINUTE + boardWait)) {
      if (d.at > at + config.searchMinutes * MINUTE) continue;
      const leave = d.at - walkTo * MINUTE - boardWait;
      const last = d.pattern.stops.length - 1;
      for (let i = d.index + 1; i <= last; i++) {
        if (!canExit(d.pattern, i)) continue;
        const stop = net.stops.get(d.pattern.stops[i]);
        if (!stop) continue;
        const arrive = arrivalAt(d, i);
        const leg: Leg = { departure: d, from: start, to: stop, exit: i, arrive };
        const walkFrom = egress.get(stop.id);
        if (walkFrom !== undefined) {
          keep({
            id: label(d),
            leave,
            arrive: arrive + walkFrom * MINUTE,
            walkTo,
            transferWalk: 0,
            walkFrom,
            legs: [leg],
            next: [],
          });
        }
        for (const t of transfers(stop.id)) {
          const board = net.stops.get(t.id);
          if (!board) continue;
          const secondWait = config.boardingMinutes(board.mode) * MINUTE;
          for (const e of firstOf(t.id, arrive + t.walk * MINUTE + secondWait)) {
            if (label(e) === label(d)) continue;
            if (
              !config.allowTransfer({
                from,
                to,
                alight: stop,
                board,
                first: d.route,
                second: e.route,
              })
            ) {
              continue;
            }
            for (let j = e.index + 1; j < e.pattern.stops.length; j++) {
              const end = egress.get(e.pattern.stops[j]);
              if (end === undefined || !canExit(e.pattern, j)) continue;
              const dest = net.stops.get(e.pattern.stops[j]);
              if (!dest) continue;
              const done = arrivalAt(e, j);
              keep({
                id: `${label(d)}+${label(e)}`,
                leave,
                arrive: done + end * MINUTE,
                walkTo,
                transferWalk: t.walk,
                walkFrom: end,
                legs: [leg, { departure: e, from: board, to: dest, exit: j, arrive: done }],
                next: [],
              });
            }
          }
        }
      }
    }
  }
  return [...best.values()];
}

function fillNext(trips: Trip[], departures: Departures, config: PlannerConfig, at: number) {
  const horizon = at + config.searchMinutes * 2 * MINUTE;
  const memo = new Map<string, Departure[]>();
  const leaving = (stop: string) => {
    let list = memo.get(stop);
    if (!list) {
      list = [];
      for (const d of departures(stop, at, horizon)) if (!d.canceled) list.push(d);
      memo.set(stop, list);
    }
    return list;
  };
  const label = (d: Departure) => config.routeLabel(d.route);
  for (const t of trips) {
    const d = t.legs[0].departure;
    const exit = t.legs[0].to;
    const next: Departure[] = [];
    for (const n of leaving(t.legs[0].from.id)) {
      if (n.at > d.at && label(n) === label(d) && n.pattern.stops.indexOf(exit.id, n.index + 1) > 0) {
        next.push(n);
        if (next.length === 2) break;
      }
    }
    t.next = next;
  }
}

/** Rides with up to one transfer, earliest arrival first, at most one per combination of routes. */
export function plan(
  net: Net,
  departures: Departures,
  config: PlannerConfig,
  from: Point,
  to: Point,
  at: number,
): Plan {
  const sameRegion = config.regionOf(from) === config.regionOf(to);
  const walkMeters = meters(from, to);
  const walk = config.walkMinutes(walkMeters);
  if (walkMeters <= config.samePlaceMeters) {
    return { trips: [], walkOnly: null, samePlace: true };
  }

  const merged = new Map<string, Trip>();
  const tiers = config.walkTiers.length ? config.walkTiers : [{ access: {}, egress: {} }];
  for (const tier of tiers) {
    const found = searchTier(net, departures, config, from, to, at, tier);
    let hasDirect = false;
    for (const trip of found) {
      const old = merged.get(trip.id);
      if (betterTrip(trip, old)) merged.set(trip.id, trip);
      if (trip.legs.length === 1) hasDirect = true;
    }
    if (hasDirect) break;
  }

  let trips = [...merged.values()];
  if (sameRegion) {
    trips = trips.filter((t) => t.arrive - t.leave < walk * MINUTE);
  }
  trips.sort((a, b) => a.arrive - b.arrive || a.legs.length - b.legs.length || b.leave - a.leave);

  let direct: Trip | undefined;
  for (const t of trips) {
    if (t.legs.length === 1) {
      direct = t;
      break;
    }
  }
  const kinds = new Set<string>();
  const kept: Trip[] = [];
  for (const t of trips) {
    if (t.legs.length === 1) {
      kept.push(t);
      continue;
    }
    const kind = t.legs.map((l) => l.departure.route.mode).join("+");
    if (kinds.has(kind)) continue;
    if (direct && direct.arrive - t.arrive <= config.rank.transferGainMinutes * MINUTE) continue;
    kinds.add(kind);
    kept.push(t);
  }

  const ranked = kept.length
    ? kept.filter((t) => t.arrive <= kept[0].arrive + config.rank.windowMinutes * MINUTE).slice(0, config.rank.maxTrips)
    : [];
  fillNext(ranked, departures, config, at);

  return {
    trips: ranked,
    walkOnly: sameRegion && walk <= config.walkOnlyMaxMinutes ? walk : null,
    samePlace: false,
  };
}

/** First boarding stops of the returned trips, unique, in trip order, at most `limit`. */
export function liveStops(plan: Plan, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  if (limit <= 0) return out;
  for (const trip of plan.trips) {
    const id = trip.legs[0] && trip.legs[0].from.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}
