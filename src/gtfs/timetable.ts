import { SERVICE_WINDOW_MINUTES } from "../../config/service-window.ts";
import { dateAddDaysYmd, nyParts } from "./route-status-core";

/**
 * Compact per-stop SIM timetable (src/data/gtfs-timetable.json). The short-key
 * layout is documented in scripts/gtfs-timetable.mjs.
 */
export type TimetableGroup = [
  /** "1"/"0" for Mon..Sun */
  days: string,
  startYmd: string,
  endYmd: string,
  /** calendar_dates exception_type 1 */
  addedYmds: string[],
  /** calendar_dates exception_type 2 */
  removedYmds: string[],
];

export type Timetable = {
  v: 1;
  /** builtAt */
  b: string;
  /** route short names */
  r: string[];
  /** service groups (identical calendar + exceptions merged) */
  g: TimetableGroup[];
  /** GTFS trip_id values; departure rows reference indices into this array when present. */
  i?: string[];
  /** GTFS trip_headsign strings aligned with `i` (same index). */
  h?: string[];
  /** stopId -> packed departure rows (see scripts/gtfs-timetable.mjs) */
  t: Record<string, number[][]>;
};

export type ScheduledDeparture = {
  at: string;
  tripId: string | null;
  headsign: string | null;
};

function entryHasTripIndices(timetable: Timetable, entry: number[]): boolean {
  return (
    Boolean(timetable.i?.length) &&
    entry.length > 2 &&
    (entry.length - 2) % 2 === 0
  );
}

/** Walk each departure on a packed timetable row (minute delta + optional trip index). */
export function forEachEntryDeparture(
  timetable: Timetable,
  entry: number[],
  visit: (minuteDelta: number, tripId: string | null, tripIndex: number | null) => void,
): void {
  const paired = entryHasTripIndices(timetable, entry);
  const step = paired ? 2 : 1;
  for (let i = 2; i < entry.length; i += step) {
    const tripIdx = paired ? (entry[i + 1] ?? null) : null;
    const tripId =
      paired && timetable.i && tripIdx != null ? (timetable.i[tripIdx] ?? null) : null;
    visit(entry[i]!, tripId, tripIdx);
  }
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Service days scanned: yesterday (after-midnight trips) through three days ahead. */
const FIRST_DAY_OFFSET = -1;
const LAST_DAY_OFFSET = 3;

type PreparedDeparture = {
  minute: number;
  tripId: string | null;
  tripIdx: number | null;
};

type PreparedEntry = {
  rd: number;
  group: number;
  departures: PreparedDeparture[];
};

const preparedStops = new WeakMap<Timetable, Map<string, PreparedEntry[]>>();
const routeIndexByTimetable = new WeakMap<Timetable, Map<string, number>>();

function routeIndex(timetable: Timetable, routeShortName: string): number {
  let index = routeIndexByTimetable.get(timetable);
  if (!index) {
    index = new Map(timetable.r.map((route, i) => [route, i]));
    routeIndexByTimetable.set(timetable, index);
  }
  return index.get(routeShortName) ?? -1;
}

/** Expand every stop once, so the first arrivals request does not pay that cost. */
export function warmTimetable(timetable: Timetable): void {
  routeIndex(timetable, timetable.r[0] ?? "");
  for (const stopId of Object.keys(timetable.t)) preparedEntries(timetable, stopId);
}

/** Absolute service-day minutes, built once per stop in this isolate. */
function preparedEntries(timetable: Timetable, stopId: string): PreparedEntry[] {
  let byStop = preparedStops.get(timetable);
  if (!byStop) {
    byStop = new Map();
    preparedStops.set(timetable, byStop);
  }
  const cached = byStop.get(stopId);
  if (cached) return cached;
  const prepared = (timetable.t[stopId] ?? []).map((entry) => {
    const departures: PreparedDeparture[] = [];
    let minute = 0;
    forEachEntryDeparture(timetable, entry, (delta, tripId, tripIdx) => {
      minute += delta;
      departures.push({ minute, tripId, tripIdx });
    });
    return { rd: entry[0]!, group: entry[1]!, departures };
  });
  byStop.set(stopId, prepared);
  return prepared;
}

function firstUpcomingIndex(
  departures: PreparedDeparture[],
  origin: number,
  nowMs: number,
): number {
  let lo = 0;
  let hi = departures.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const at = origin + departures[mid]!.minute * MINUTE_MS;
    if (at < nowMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function ymdParts(ymd: string): [number, number, number] {
  return [Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))];
}

const dayMaskByYmd = new Map<string, number>();

/** Index into the Mon..Sun day mask for a calendar date. */
function dayMaskIndex(ymd: string): number {
  const cached = dayMaskByYmd.get(ymd);
  if (cached != null) return cached;
  const [y, m, d] = ymdParts(ymd);
  const index = (new Date(Date.UTC(y, m, d)).getUTCDay() + 6) % 7;
  dayMaskByYmd.set(ymd, index);
  return index;
}

function groupRunsOn(group: TimetableGroup, ymd: string): boolean {
  const [days, start, end, added, removed] = group;
  if (added.includes(ymd)) return true;
  if (removed.includes(ymd)) return false;
  return ymd >= start && ymd <= end && days[dayMaskIndex(ymd)] === "1";
}

/**
 * GTFS service-day origin: noon in America/New_York minus 12h. That is local
 * midnight except on DST days, where it is the spec's "noon minus 12h" instant.
 */
const originByYmd = new Map<string, number>();

function serviceDayOriginMs(ymd: string): number {
  const cached = originByYmd.get(ymd);
  if (cached != null) return cached;
  const [y, m, d] = ymdParts(ymd);
  // Probe mid-afternoon UTC: DST switches at 2am local, so the offset there is
  // the offset at local noon.
  const probeLocal = nyParts(new Date(Date.UTC(y, m, d, 16)));
  const offsetMs = (probeLocal.minutes - 16 * 60) * MINUTE_MS;
  const origin = Date.UTC(y, m, d, 12) - offsetMs - 12 * HOUR_MS;
  originByYmd.set(ymd, origin);
  return origin;
}

/**
 * Next scheduled departures (ISO strings, ascending) from `stopId` for one
 * route + direction at or after `now`, honoring weekday/Saturday/Sunday service
 * and calendar_dates exceptions in America/New_York. GTFS times past 24:00 are
 * attributed to the previous service day, so a 00:30 departure on Saturday
 * comes from Friday's service. Returns [] when nothing is scheduled.
 */
export function nextScheduledDeparturesDetailed(
  timetable: Timetable,
  stopId: string,
  routeShortName: string,
  directionId: number,
  now: Date,
  count: number,
): ScheduledDeparture[] {
  if (count <= 0) return [];
  const routeIdx = routeIndex(timetable, routeShortName.trim().toUpperCase());
  if (routeIdx < 0 || !timetable.t[stopId]) return [];
  const rd = routeIdx * 2 + (directionId === 1 ? 1 : 0);
  const matching = preparedEntries(timetable, stopId).filter((entry) => entry.rd === rd);
  if (!matching.length) return [];

  const nowMs = now.getTime();
  const today = nyParts(now).ymd;
  const found = new Map<number, { tripId: string | null; headsign: string | null }>();
  /** Latest time that can still enter the earliest `count` results. */
  let cutoff: number | null = null;
  const refreshCutoff = () => {
    if (found.size < count) {
      cutoff = null;
      return;
    }
    const times = [...found.keys()].sort((a, b) => a - b);
    cutoff = times[count - 1]!;
  };

  for (let offset = FIRST_DAY_OFFSET; offset <= LAST_DAY_OFFSET; offset++) {
    const ymd = dateAddDaysYmd(today, offset);
    let origin: number | null = null;
    for (const entry of matching) {
      const group = timetable.g[entry.group];
      if (!group || !groupRunsOn(group, ymd)) continue;
      origin ??= serviceDayOriginMs(ymd);
      const start = firstUpcomingIndex(entry.departures, origin, nowMs);
      for (let i = start; i < entry.departures.length; i++) {
        const departure = entry.departures[i]!;
        const at = origin + departure.minute * MINUTE_MS;
        // Departures in one row only move forward, so later ones cannot beat the cutoff.
        if (cutoff != null && at > cutoff) break;
        if (found.has(at)) continue;
        const headsign =
          departure.tripIdx != null && timetable.h
            ? (timetable.h[departure.tripIdx] ?? null)
            : null;
        found.set(at, { tripId: departure.tripId, headsign });
        if (found.size >= count) refreshCutoff();
      }
    }
    // A later service day can still have a clock time earlier than this day's
    // after-midnight trips. Stop only when the next day's origin is already past the cutoff.
    if (found.size >= count && cutoff != null && offset < LAST_DAY_OFFSET) {
      const nextOrigin = serviceDayOriginMs(dateAddDaysYmd(today, offset + 1));
      if (nextOrigin > cutoff) break;
    }
  }
  return [...found.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(0, count)
    .map(([at, meta]) => ({
      at: new Date(at).toISOString(),
      tripId: meta.tripId,
      headsign: meta.headsign,
    }));
}

export function nextScheduledDepartures(
  timetable: Timetable,
  stopId: string,
  routeShortName: string,
  directionId: number,
  now: Date,
  count: number,
): string[] {
  return nextScheduledDeparturesDetailed(
    timetable,
    stopId,
    routeShortName,
    directionId,
    now,
    count,
  ).map((row) => row.at);
}

/**
 * Routes with a scheduled stop departure in [now - graceMin, now + windowMin] at any stop,
 * i.e. a trip is on the road or about to leave. Covers every route in the timetable.
 */
export function activeServiceSoon(
  timetable: Timetable,
  now: Date,
  windowMin = SERVICE_WINDOW_MINUTES,
  graceMin = 5,
  acceptTrip?: (
    routeShortName: string,
    gtfsDirectionId: 0 | 1,
  ) => boolean,
) {
  const byDirection: [string[], string[]] = [[], []];
  const nowMs = now.getTime();
  const from = nowMs - graceMin * MINUTE_MS;
  const to = nowMs + windowMin * MINUTE_MS;
  const today = nyParts(now).ymd;
  const active = new Set<number>();
  for (let offset = FIRST_DAY_OFFSET; offset <= 0; offset++) {
    const ymd = dateAddDaysYmd(today, offset);
    const origin = serviceDayOriginMs(ymd);
    const running = new Map<number, boolean>();
    for (const entries of Object.values(timetable.t)) {
      for (const entry of entries) {
        const rd = entry[0]!;
        const routeIdx = rd >> 1;
        const gtfsDirectionId = (rd & 1) as 0 | 1;
        const routeShortName = timetable.r[routeIdx]!;
        if (acceptTrip && !acceptTrip(routeShortName, gtfsDirectionId)) continue;
        if (active.has(rd)) continue;
        let ok = running.get(entry[1]);
        if (ok === undefined) {
          const group = timetable.g[entry[1]];
          ok = !!group && groupRunsOn(group, ymd);
          running.set(entry[1], ok);
        }
        if (!ok) continue;
        let minute = 0;
        let matched = false;
        forEachEntryDeparture(timetable, entry, (delta, _tripId, _tripIdx) => {
          if (matched) return;
          minute += delta;
          const at = origin + minute * MINUTE_MS;
          if (at > to) {
            matched = true;
            return;
          }
          if (at >= from) {
            active.add(rd);
            byDirection[gtfsDirectionId].push(routeShortName);
            matched = true;
          }
        });
      }
    }
  }
  const routes = [...new Set(byDirection.flat())].sort();
  return { routes, byDirection };
}

export function activeRoutesSoon(...args: Parameters<typeof activeServiceSoon>): string[] {
  return activeServiceSoon(...args).routes;
}

/** Routes with a scheduled pickup (boardable) at `stopId` per compact timetable. */
export function boardableRoutesAtStop(
  timetable: Timetable,
  stopId: string,
): string[] {
  const entries = timetable.t[stopId];
  if (!entries?.length) return [];
  const routes = new Set<string>();
  for (const entry of entries) {
    const routeIdx = entry[0] >> 1;
    const route = timetable.r[routeIdx];
    if (route) routes.add(route);
  }
  return [...routes].sort((a, b) => a.localeCompare(b));
}

/** Route + GTFS direction_id pairs where passengers can board at `stopId`. */
export function boardableRouteDirectionsAtStop(
  timetable: Timetable,
  stopId: string,
): Array<{ routeShortName: string; directionId: 0 | 1 }> {
  const entries = timetable.t[stopId];
  if (!entries?.length) return [];
  const seen = new Set<string>();
  const out: Array<{ routeShortName: string; directionId: 0 | 1 }> = [];
  for (const entry of entries) {
    const rd = entry[0];
    const routeIdx = rd >> 1;
    const directionId = (rd & 1) as 0 | 1;
    const routeShortName = timetable.r[routeIdx];
    if (!routeShortName) continue;
    const key = `${routeShortName}:${directionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ routeShortName, directionId });
  }
  return out;
}
