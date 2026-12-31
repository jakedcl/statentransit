import { canBoard } from "./net.ts";
import { dayStart } from "./time.ts";
import type { Departure, LiveAdapter, Net, Pattern, Run } from "./types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const serviceDay = (at: number) => new Date(at).toISOString().slice(0, 10).split("-").join("");

/** Service days that can have trips running between two times. */
export function daysBetween(net: Net, from: number, to: number, timeZone: string) {
  const first = dayStart(net.firstDate, timeZone);
  const out: { day: number; start: number }[] = [];
  // Trips after midnight belong to the day before.
  for (let day = Math.max(0, Math.floor((from - first) / DAY) - 1); ; day++) {
    const noon = Date.UTC(+net.firstDate.slice(0, 4), +net.firstDate.slice(4, 6) - 1, +net.firstDate.slice(6) + day, 12);
    const start = dayStart(serviceDay(noon), timeZone);
    if (start > to) return out;
    out.push({ day, start });
  }
}

/** Scheduled runs of a pattern that reach stop `index` between two times. */
export function runs(
  net: Net,
  pattern: Pattern,
  index: number,
  days: { day: number; start: number }[],
  from: number,
  to: number,
): Run[] {
  const out: Run[] = [];
  for (const { day, start } of days) {
    for (let i = 0; i < pattern.trips.length; i++) {
      const trip = pattern.trips[i];
      const service = trip[0];
      const begins = trip[1];
      const p = trip[2];
      const id = trip[3];
      const row = net.services[service];
      if (!row || row.charAt(day) !== "1") continue;
      const profile = pattern.profiles[p];
      const at = start + (begins + profile[index]) * MINUTE;
      if (at >= from && at <= to) {
        out.push({ key: `${pattern.id}.${day}.${i}`, id, day, start: start + begins * MINUTE, profile });
      }
    }
  }
  return out;
}

/** Departures from a stop between two times, soonest first. Live times replace scheduled ones. */
export function departures<M extends string = string, D extends string = string>(
  net: Net<M, D>,
  adapter: LiveAdapter<M, D> | null,
  timeZone: string,
  stopId: string,
  from: number,
  to: number,
): Departure<M, D>[] {
  const out: Departure<M, D>[] = [];
  const calls = (net.calls.get(stopId) ?? []).filter(({ pattern, index }) => canBoard(pattern, index));
  if (!calls.length) return out;

  const extra = adapter && adapter.extra ? adapter.extra(stopId, calls, from, to) : null;
  if (extra) {
    for (const d of extra.departures) out.push(d);
  }

  let maxLateMs = 0;
  if (adapter && adapter.maxLate) {
    for (const { pattern } of calls) {
      const route = net.routes.get(pattern.route);
      if (!route) continue;
      const late = adapter.maxLate(route.mode) * MINUTE;
      if (late > maxLateMs) maxLateMs = late;
    }
  }
  const days = daysBetween(net, from - 60 * MINUTE - maxLateMs, to, timeZone);

  for (const { pattern, index } of calls) {
    const route = net.routes.get(pattern.route);
    if (!route) continue;
    const lateMin = adapter && adapter.maxLate ? adapter.maxLate(route.mode) : 0;
    const handover = extra && extra.scheduleFrom ? extra.scheduleFrom(pattern) : 0;
    const start = Math.max(from - lateMin * MINUTE, handover);
    for (const run of runs(net, pattern, index, days, start, to)) {
      const planned = run.start + run.profile[index] * MINUTE;
      const live = adapter && adapter.run ? adapter.run(run, pattern, index, planned) : null;
      const at = live ? live.at : planned;
      if (at < from || at > to) continue;
      const departure: Departure<M, D> = {
        key: run.key,
        route,
        pattern,
        index,
        at,
        profile: run.profile,
        live: Boolean(live && live.live),
      };
      if (live && live.times) departure.times = live.times;
      if (live && live.late !== undefined) departure.late = live.late;
      if (live && live.canceled) departure.canceled = true;
      if (live && live.ref) departure.ref = live.ref;
      out.push(departure);
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export function arrivalAt(d: Departure, index: number): number {
  const ride = (d.profile[index] - d.profile[d.index]) * MINUTE;
  const predicted = d.times ? d.times.get(index) : undefined;
  // A late departure can outrun a stale arrival prediction, so never show less than most of the ride.
  return predicted ? Math.max(predicted, d.at + ride * 0.7) : d.at + ride;
}

export function bindDepartures<M extends string = string, D extends string = string>(
  net: Net<M, D>,
  adapter: LiveAdapter<M, D> | null,
  timeZone: string,
) {
  return (stopId: string, from: number, to: number) => departures(net, adapter, timeZone, stopId, from, to);
}
