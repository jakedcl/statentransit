import {
  formatNamespacedStopId,
  parseNamespacedStopId,
} from "../gtfs/agency-types";
import type { GtfsCalendar } from "../gtfs/schedule-data";
import {
  nextScheduleDepartures,
  type ScheduleEngineBundle,
  type ScheduleEngineDeparture,
} from "./schedule-engine";

export const SIFERRY_AGENCY_ID = "nyc-dot-siferry";

export type SiferryTerminal = {
  stopId: string;
  localStopId: string;
  name: string;
  lat: number;
  lon: number;
  destinationStopId: string | null;
};

export type SiferryDepartureRow = {
  t: string;
  tripId: string;
  arr: string;
  dest: string;
};

export type SiferryScheduleBundle = {
  agencyId: string;
  builtAt: string;
  sourceUrl: string;
  feedVersion: string | null;
  feedStartDate: string | null;
  feedEndDate: string | null;
  timezone: string;
  route: {
    routeId: string;
    shortName: string;
    longName: string;
    color: string;
    textColor: string;
  };
  terminals: SiferryTerminal[];
  shapes: Record<string, Array<[number, number]>>;
  calendars: Record<string, GtfsCalendar>;
  calendarDates: Array<{
    date: string;
    serviceId: string;
    exceptionType: 1 | 2;
  }>;
  departures: Record<string, Record<string, SiferryDepartureRow[]>>;
};

export type SiferryDeparture = {
  tripId: string;
  stopId: string;
  destinationStopId: string;
  departureTime: string;
  arrivalTime: string;
  serviceId: string;
  serviceDate: string;
};

function asEngineBundle(schedule: SiferryScheduleBundle): ScheduleEngineBundle {
  return {
    agencyId: schedule.agencyId,
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    stops: schedule.terminals,
    departures: schedule.departures,
  };
}

export function siferryTerminal(
  schedule: SiferryScheduleBundle,
  stopId: string,
): SiferryTerminal | null {
  const parsed = parseNamespacedStopId(stopId);
  if (parsed.agencyId !== SIFERRY_AGENCY_ID) return null;
  return (
    schedule.terminals.find((t) => t.localStopId === parsed.localStopId) ?? null
  );
}

function toSiferryDeparture(row: ScheduleEngineDeparture): SiferryDeparture {
  return {
    tripId: row.tripId,
    stopId: row.stopId,
    destinationStopId: row.destinationStopId,
    departureTime: row.departureTime,
    arrivalTime: row.arrivalTime,
    serviceId: row.serviceId,
    serviceDate: row.serviceDate,
  };
}

/**
 * Next `limit` SI Ferry departures from `stopId` at or after `at`.
 * Service calendars (weekday / weekend / holiday + calendar_dates) are applied
 * on the America/New_York calendar date of each departure. Feed times stay
 * inside 00:00–23:59, so overnight boats belong to the new calendar day
 * (Friday 23:30 weekday, then Saturday 00:00 weekend).
 */
export function nextSiferryDepartures(
  schedule: SiferryScheduleBundle,
  stopId: string,
  at: Date,
  limit: number,
  destinationStopId?: string | null,
): SiferryDeparture[] {
  if (limit <= 0) return [];
  const terminal = siferryTerminal(schedule, stopId);
  if (!terminal) return [];
  if (
    destinationStopId &&
    terminal.destinationStopId &&
    destinationStopId !== terminal.destinationStopId
  ) {
    return [];
  }

  return nextScheduleDepartures(
    asEngineBundle(schedule),
    terminal.stopId,
    at,
    limit,
    destinationStopId,
  ).map(toSiferryDeparture);
}

export function siferryDestinationStopId(localStopId: string): string {
  return formatNamespacedStopId(SIFERRY_AGENCY_ID, localStopId);
}
