/**
 * jctransit PATH handover and ferry matching, as a LiveAdapter.
 * Ported from jctransit `client/lib/engine.ts` so fixture results can be compared.
 */
import { daysBetween, runs } from "../schedule.ts";
import type { Call, Departure, LiveAdapter, Net, Pattern, Run } from "../types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const FERRY_LIVE_WINDOW = 45 * MINUTE;
const FERRY_MAX_LATE = 90 * MINUTE;
const FERRY_MATCH_WINDOW = 15 * MINUTE;
const PATH_HANDOVER = 3 * MINUTE;

export type PathTrain = { station: string; line: string; dir: string; target: string; at: number };
export type FerryTrip = { trip: string; boat?: string; canceled?: boolean; stops: [string, number][] };
export type Boat = { id: string; trip: string | null };
export type LiveData = {
  at: number;
  path: PathTrain[] | null;
  ferry: { trips: FerryTrip[]; boats: Boat[] } | null;
};

type FerryMatch = { times: Map<number, number>; live: boolean; canceled: boolean };
type FerryPair = { key: string; gap: number; pattern: Pattern; offset: number; trip: FerryTrip };

const lineGroup = (route: string) => (route === "ATW" ? "YEL" : route);

function matchFerries(net: Net, trips: FerryTrip[], now: number, timeZone: string): FerryPair[] {
  const patterns = net.patterns.filter((p) => net.routes.get(p.route)?.mode === "ferry");
  const days = daysBetween(net, now - DAY / 2, now + DAY, timeZone);
  const pairs: (FerryPair & { sameId: boolean })[] = [];
  for (const trip of trips) {
    if (!trip.stops.length) continue;
    const ids = trip.stops.map(([id]) => `ferry-${id}`);
    const first = trip.stops[0][1];
    for (const pattern of patterns) {
      const offset = pattern.stops.length - ids.length;
      if (offset < 0 || !ids.every((id, i) => pattern.stops[i + offset] === id)) continue;
      for (const run of runs(net, pattern, offset, days, first - FERRY_MAX_LATE, first + FERRY_MATCH_WINDOW)) {
        const gap = Math.abs(run.start + run.profile[offset] * MINUTE - first);
        pairs.push({ key: run.key, gap, pattern, offset, trip, sameId: run.id === trip.trip });
      }
    }
  }
  const exact = pairs.filter((p) => p.sameId).sort((a, b) => a.gap - b.gap);
  const idsHold = exact.length > 0 && exact[Math.floor((exact.length - 1) / 2)].gap <= 5 * MINUTE;
  const list = idsHold ? exact : pairs.filter((p) => p.gap <= FERRY_MATCH_WINDOW).sort((a, b) => a.gap - b.gap);
  const usedTrips = new Set<string>();
  const usedKeys = new Set<string>();
  return list.filter((p) => {
    if (usedTrips.has(p.trip.trip) || usedKeys.has(p.key)) return false;
    usedTrips.add(p.trip.trip);
    usedKeys.add(p.key);
    return true;
  });
}

export function jcLiveAdapter(net: Net, data: LiveData, timeZone: string): LiveAdapter {
  let path: Map<string, PathTrain[]> | null = null;
  if (data.path) {
    path = new Map();
    for (const t of data.path) {
      const key = `path-${t.station}|${t.dir}`;
      let list = path.get(key);
      if (!list) {
        list = [];
        path.set(key, list);
      }
      list.push(t);
    }
    for (const list of path.values()) list.sort((a, b) => a.at - b.at);
  }

  const ferry = new Map<string, FerryMatch>();
  if (data.ferry) {
    const reporting = new Set(data.ferry.boats.map((b) => b.id));
    for (const c of matchFerries(net, data.ferry.trips, data.at, timeZone)) {
      const { trip: t, offset } = c;
      ferry.set(c.key, {
        canceled: Boolean(t.canceled),
        live: Boolean(t.boat && reporting.has(t.boat)) && t.stops[0][1] - data.at < FERRY_LIVE_WINDOW,
        times: new Map(t.stops.map(([, at], i) => [i + offset, at])),
      });
    }
  }

  return {
    extra(stopId: string, calls: Call[], from: number, to: number) {
      const departures: Departure[] = [];
      const handover = new Map<string, number>();
      if (!stopId.startsWith("path-") || !path) return { departures };
      for (const dir of ["ny", "nj"]) {
        for (const t of path.get(`${stopId}|${dir}`) ?? []) {
          const group = `${lineGroup(t.line)}|${dir}`;
          handover.set(group, Math.max(handover.get(group) ?? 0, t.at + PATH_HANDOVER));
          if (t.at < from || t.at > to) continue;
          const call = calls.find(({ pattern }) => pattern.route === t.line && pattern.dir === dir);
          if (!call) continue;
          const route = net.routes.get(t.line);
          if (!route) continue;
          departures.push({
            key: `live.${t.line}.${dir}.${t.at}`,
            route,
            pattern: call.pattern,
            index: call.index,
            at: t.at,
            live: true,
            profile: call.pattern.profiles[0],
          });
        }
      }
      return {
        departures,
        scheduleFrom: (p: Pattern) => handover.get(`${lineGroup(p.route)}|${p.dir}`) ?? 0,
      };
    },
    run(run: Run, pattern: Pattern, index: number, planned: number) {
      if (net.routes.get(pattern.route)?.mode !== "ferry") return null;
      const match = ferry.get(run.key);
      if (!match) return null;
      const predicted = match.times.get(index);
      const at = Math.max(predicted ?? 0, planned);
      return {
        at,
        live: Boolean(match.live && predicted),
        times: match.times,
        late: predicted ? Math.round((at - planned) / MINUTE) : 0,
        canceled: match.canceled,
      };
    },
    maxLate(mode: string) {
      return mode === "ferry" ? 90 : 0;
    },
  };
}
