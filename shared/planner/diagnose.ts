import { meters } from "./geo.ts";
import { canBoard, canExit } from "./net.ts";
import { plan } from "./planner.ts";
import type {
  Departures,
  Diagnosis,
  Near,
  Net,
  Pattern,
  PlannerConfig,
  Point,
  Stop,
  WalkTier,
} from "./types.ts";

const MINUTE = 60_000;
const LOOKAHEAD = 24 * 60 * MINUTE;

function widest(tiers: WalkTier[]): WalkTier {
  const access: Record<string, number> = {};
  const egress: Record<string, number> = {};
  for (const tier of tiers) {
    for (const mode of Object.keys(tier.access)) {
      access[mode] = Math.max(access[mode] ?? 0, tier.access[mode]);
    }
    for (const mode of Object.keys(tier.egress)) {
      egress[mode] = Math.max(egress[mode] ?? 0, tier.egress[mode]);
    }
  }
  return { access, egress };
}

function nearestStop<M extends string>(net: Net<M>, from: Point, region: string): Near<M> | null {
  let best: Near<M> | null = null;
  for (const stop of net.stops.values()) {
    if (stop.region !== region) continue;
    const distance = meters(from, stop);
    if (!best || distance < best.distance) best = { stop, distance };
  }
  return best;
}

function stopsWithin<M extends string>(
  net: Net<M>,
  p: Point,
  region: string,
  limits: Record<string, number>,
): Stop<M>[] {
  const out: Stop<M>[] = [];
  for (const s of net.stops.values()) {
    if (s.region !== region) continue;
    const limit = limits[s.mode];
    if (limit === undefined) continue;
    if (meters(p, s) <= limit) out.push(s);
  }
  return out;
}

function canReachExit(pattern: Pattern, fromIndex: number, egress: Set<string>): boolean {
  for (let i = fromIndex + 1; i < pattern.stops.length; i++) {
    if (canExit(pattern, i) && egress.has(pattern.stops[i])) return true;
  }
  return false;
}

/** True when a permitted ride exists if time is ignored. */
function connected(
  net: Net,
  config: PlannerConfig,
  from: Point,
  to: Point,
  access: Stop[],
  egress: Stop[],
): boolean {
  const egressIds = new Set(egress.map((s) => s.id));
  const transferLimit = config.transferMeters;

  for (const start of access) {
    const calls = net.calls.get(start.id) ?? [];
    for (const { pattern, index } of calls) {
      if (!canBoard(pattern, index)) continue;
      if (canReachExit(pattern, index, egressIds)) return true;
      const route = net.routes.get(pattern.route);
      if (!route) continue;
      for (let i = index + 1; i < pattern.stops.length; i++) {
        if (!canExit(pattern, i)) continue;
        const alight = net.stops.get(pattern.stops[i]);
        if (!alight) continue;
        for (const board of net.stops.values()) {
          if (board.region !== alight.region) continue;
          if (meters(alight, board) > transferLimit) continue;
          const secondCalls = net.calls.get(board.id) ?? [];
          for (const next of secondCalls) {
            if (!canBoard(next.pattern, next.index)) continue;
            const second = net.routes.get(next.pattern.route);
            if (!second) continue;
            if (config.routeLabel(route) === config.routeLabel(second)) continue;
            if (
              !config.allowTransfer({
                from,
                to,
                alight,
                board,
                first: route,
                second,
              })
            ) {
              continue;
            }
            if (canReachExit(next.pattern, next.index, egressIds)) return true;
          }
        }
      }
    }
  }
  return false;
}

function nextServiceAt(
  net: Net,
  departures: Departures,
  config: PlannerConfig,
  from: Point,
  to: Point,
  at: number,
): number | null {
  const end = at + LOOKAHEAD;
  const step = 15 * MINUTE;
  for (let t = at; t <= end; t += step) {
    const result = plan(net, departures, { ...config, searchMinutes: Math.max(config.searchMinutes, 90) }, from, to, t);
    if (result.trips.length) return result.trips[0].leave;
    if (result.samePlace) return null;
  }
  return null;
}

/**
 * Why `plan` found no trip. Call only when `trips` is empty.
 * `not_running` means a permitted connection exists when time is ignored.
 */
export function diagnose(
  net: Net,
  departures: Departures,
  config: PlannerConfig,
  from: Point,
  to: Point,
  at: number,
): Diagnosis {
  const fromRegion = config.regionOf(from);
  const toRegion = config.regionOf(to);
  const tier = widest(config.walkTiers);
  const startStops = stopsWithin(net, from, fromRegion, tier.access);
  const endStops = stopsWithin(net, to, toRegion, tier.egress);
  const nearestStart = nearestStop(net, from, fromRegion);
  const nearestEnd = nearestStop(net, to, toRegion);

  if (!startStops.length && !endStops.length) {
    return { reason: "no_stops_both", nearestStart, nearestEnd, nextServiceAt: null };
  }
  if (!startStops.length) {
    return { reason: "no_stops_start", nearestStart, nearestEnd, nextServiceAt: null };
  }
  if (!endStops.length) {
    return { reason: "no_stops_end", nearestStart, nearestEnd, nextServiceAt: null };
  }

  if (connected(net, config, from, to, startStops, endStops)) {
    return {
      reason: "not_running",
      nearestStart,
      nearestEnd,
      nextServiceAt: nextServiceAt(net, departures, config, from, to, at),
    };
  }
  return { reason: "no_connection", nearestStart, nearestEnd, nextServiceAt: null };
}
