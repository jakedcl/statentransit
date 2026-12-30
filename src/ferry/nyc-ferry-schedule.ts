import type { GtfsCalendar } from "../gtfs/schedule-data";
import {
  nextScheduleDepartures,
  scheduleEngineStop,
  type ScheduleEngineBundle,
  type ScheduleEngineDeparture,
} from "./schedule-engine";

export const NYCFERRY_AGENCY_ID = "nyc-ferry";

export type NycFerryStop = {
  stopId: string;
  localStopId: string;
  name: string;
  lat: number;
  lon: number;
};

export type NycFerryDepartureRow = {
  t: string;
  tripId: string;
  arr: string;
  dest: string;
  routeId: string;
  headsign: string;
  directionId: number;
};

export type NycFerryScheduleBundle = {
  agencyId: string;
  builtAt: string;
  sourceUrl: string;
  feedVersion: string | null;
  feedStartDate: string | null;
  feedEndDate: string | null;
  timezone: string;
  fare: string;
  routes: Array<{
    routeId: string;
    shortName: string;
    longName: string;
    color: string;
    textColor: string;
    routeType: number;
  }>;
  terminals: NycFerryStop[];
  shapes: Record<string, Array<[number, number]>>;
  routeShapes: Record<string, string>;
  calendars: Record<string, GtfsCalendar>;
  calendarDates: Array<{
    date: string;
    serviceId: string;
    exceptionType: 1 | 2;
  }>;
  departures: Record<string, Record<string, NycFerryDepartureRow[]>>;
};

export type NycFerryDeparture = ScheduleEngineDeparture;

function asEngineBundle(schedule: NycFerryScheduleBundle): ScheduleEngineBundle {
  return {
    agencyId: schedule.agencyId,
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    stops: schedule.terminals,
    departures: schedule.departures,
  };
}

export function nycferryStop(
  schedule: NycFerryScheduleBundle,
  stopId: string,
): NycFerryStop | null {
  const stop = scheduleEngineStop(asEngineBundle(schedule), stopId);
  if (!stop) return null;
  return schedule.terminals.find((t) => t.localStopId === stop.localStopId) ?? null;
}

export function nextNycFerryDepartures(
  schedule: NycFerryScheduleBundle,
  stopId: string,
  at: Date,
  limit: number,
  destinationStopId?: string | null,
): NycFerryDeparture[] {
  return nextScheduleDepartures(
    asEngineBundle(schedule),
    stopId,
    at,
    limit,
    destinationStopId,
  );
}
