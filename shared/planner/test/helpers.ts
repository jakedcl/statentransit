import { bindDepartures, buildNet, dayStart, plan } from "../index.ts";
import type { LiveAdapter, Net, Plan, PlannerConfig, Point, RawNet } from "../types.ts";

export const MIN = 60_000;

export function loadNet(raw: RawNet, config: PlannerConfig): Net {
  return buildNet(raw, config.regionOf);
}

export function atOn(firstClockDay: string, timeZone: string, minute: number): number {
  return dayStart(firstClockDay, timeZone) + minute * MIN;
}

export function planOn(
  net: Net,
  config: PlannerConfig,
  from: Point,
  to: Point,
  at: number,
  adapter: LiveAdapter | null = null,
): Plan {
  return plan(net, bindDepartures(net, adapter, config.timeZone), config, from, to, at);
}

export function tripSummary(plan: Plan) {
  return plan.trips.map((t) => ({
    id: t.id,
    leave: t.leave,
    arrive: t.arrive,
    walkTo: t.walkTo,
    transferWalk: t.transferWalk,
    walkFrom: t.walkFrom,
    routes: t.legs.map((l) => l.departure.route.id),
    board: t.legs.map((l) => l.from.id),
    alight: t.legs.map((l) => l.to.id),
    next: t.next.map((d) => d.at),
  }));
}
