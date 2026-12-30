import type { GtfsCalendar } from "../gtfs/schedule-data";
import {
  nextScheduleDepartures,
  scheduleEngineStop,
  type ScheduleEngineBundle,
  type ScheduleEngineDeparture,
  type ScheduleEngineRow,
} from "../ferry/schedule-engine";

export const PATH_AGENCY_ID = "path";

export type PathStation = {
  stopId: string;
  localStopId: string;
  shortCode: string;
  name: string;
  lat: number;
  lon: number;
};

export type PathPattern = {
  routeId: string;
  directionId: number;
  headsign: string;
  dest: string;
  stops: string[];
};

export type PathPackedTrip = {
  id: string;
  p: number;
  /** Departure seconds from service-day midnight; may exceed 24h. */
  t: number[];
  arr: number;
  skip?: number[];
};

export function secondsToGtfsTime(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export type PathScheduleBundle = {
  agencyId: string;
  builtAt: string;
  sourceUrl: string;
  feedVersion: string | null;
  feedStartDate: string | null;
  feedEndDate: string | null;
  timezone: string;
  fare: string | null;
  routes: Array<{
    routeId: string;
    shortName: string;
    longName: string;
    color: string;
    textColor: string;
    routeType: number;
  }>;
  stations: PathStation[];
  aliases: Record<string, string>;
  patterns: PathPattern[];
  lines: Record<string, Array<[number, number]>>;
  calendars: Record<string, GtfsCalendar>;
  calendarDates: Array<{
    date: string;
    serviceId: string;
    exceptionType: 1 | 2;
  }>;
  trips: Record<string, PathPackedTrip[]>;
};

export type PathDeparture = ScheduleEngineDeparture;

const HEADSIGN_ALIASES: Record<string, string> = {
  wtc: "World Trade Center",
  "world trade center": "World Trade Center",
  nwk: "Newark",
  newark: "Newark",
  hob: "Hoboken",
  hoboken: "Hoboken",
  jsq: "Journal Square",
  "journal square": "Journal Square",
  "33s": "33rd Street",
  "33rd": "33rd Street",
  "33rd st": "33rd Street",
  "33rd street": "33rd Street",
  "33 street": "33rd Street",
  "33 st": "33rd Street",
};

export function resolvePathHeadsign(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const key = raw.trim().toLowerCase().replace(/\./g, "");
  return HEADSIGN_ALIASES[key] ?? raw.trim();
}

export function resolvePathStationId(
  schedule: PathScheduleBundle,
  localOrAlias: string,
): string | null {
  const raw = localOrAlias.trim();
  if (!raw) return null;
  return schedule.aliases[raw] ?? schedule.aliases[raw.toUpperCase()] ?? null;
}

/** Expand compact pattern/trip arrays into the shared engine departure table. */
export function expandPathDepartures(
  schedule: PathScheduleBundle,
): Record<string, Record<string, ScheduleEngineRow[]>> {
  const departures: Record<string, Record<string, ScheduleEngineRow[]>> = {};
  for (const [serviceId, trips] of Object.entries(schedule.trips)) {
    const byStop: Record<string, ScheduleEngineRow[]> = {};
    for (const trip of trips) {
      const pattern = schedule.patterns[trip.p];
      if (!pattern) continue;
      const skip = new Set(trip.skip ?? []);
      const last = pattern.stops.length - 1;
      for (let i = 0; i < last; i++) {
        if (skip.has(i)) continue;
        const localStopId = pattern.stops[i];
        const t = trip.t[i];
        if (!localStopId || t === undefined) continue;
        byStop[localStopId] ??= [];
        byStop[localStopId].push({
          t: secondsToGtfsTime(t),
          tripId: trip.id,
          arr: secondsToGtfsTime(trip.arr),
          dest: pattern.dest,
          routeId: pattern.routeId,
          headsign: pattern.headsign,
          directionId: pattern.directionId,
        });
      }
    }
    for (const list of Object.values(byStop)) {
      list.sort((a, b) => a.t.localeCompare(b.t) || a.tripId.localeCompare(b.tripId));
    }
    departures[serviceId] = byStop;
  }
  return departures;
}

export function pathEngineBundle(schedule: PathScheduleBundle): ScheduleEngineBundle {
  return {
    agencyId: schedule.agencyId,
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    stops: schedule.stations,
    departures: expandPathDepartures(schedule),
  };
}

export function pathStation(
  schedule: PathScheduleBundle,
  stopId: string,
): PathStation | null {
  const engine = {
    agencyId: schedule.agencyId,
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    stops: schedule.stations,
    departures: {},
  };
  const direct = scheduleEngineStop(engine, stopId);
  if (direct) {
    return schedule.stations.find((s) => s.localStopId === direct.localStopId) ?? null;
  }
  const parsedLocal = stopId.includes(":") ? stopId.slice(stopId.indexOf(":") + 1) : stopId;
  const resolved = resolvePathStationId(schedule, parsedLocal);
  if (!resolved) return null;
  return schedule.stations.find((s) => s.localStopId === resolved) ?? null;
}

export function nextPathDepartures(
  schedule: PathScheduleBundle,
  stopId: string,
  at: Date,
  limit: number,
  destinationStopId?: string | null,
  headsign?: string | null,
  engine?: ScheduleEngineBundle,
): PathDeparture[] {
  const bundle = engine ?? pathEngineBundle(schedule);
  const station = pathStation(schedule, stopId);
  if (!station) return [];
  let dest = destinationStopId ?? null;
  if (dest) {
    const destStation = pathStation(schedule, dest);
    dest = destStation?.stopId ?? dest;
  }
  return nextScheduleDepartures(bundle, station.stopId, at, limit, dest, {
    destinationStopId: dest,
    headsign: resolvePathHeadsign(headsign),
  });
}
