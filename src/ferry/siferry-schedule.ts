import {
  formatNamespacedStopId,
  parseNamespacedStopId,
} from "../gtfs/agency-types";
import {
  activeServiceIdsForDate,
  dateAddDaysYmd,
  nyParts,
  nyServiceDayMinutesToUtcMs,
  weekdayShortForYmd,
} from "../gtfs/route-status-core";
import type { GtfsCalendar, GtfsScheduleBundle } from "../gtfs/schedule-data";
import { gtfsTimeToMinutes } from "../gtfs/time";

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

const LOOKAHEAD_DAYS = 3;

function asCalendarBundle(schedule: SiferryScheduleBundle): GtfsScheduleBundle {
  return {
    builtAt: schedule.builtAt,
    sourceUrl: schedule.sourceUrl,
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    routes: {},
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

  const calendarBundle = asCalendarBundle(schedule);
  const nowMs = at.getTime();
  const today = nyParts(at).ymd;
  const found: SiferryDeparture[] = [];

  for (let offset = 0; offset <= LOOKAHEAD_DAYS; offset++) {
    const ymd = dateAddDaysYmd(today, offset);
    const weekday = weekdayShortForYmd(ymd);
    const services = activeServiceIdsForDate(calendarBundle, ymd, weekday);
    for (const serviceId of services) {
      const rows = schedule.departures[serviceId]?.[terminal.localStopId] ?? [];
      for (const row of rows) {
        const depMs = nyServiceDayMinutesToUtcMs(ymd, gtfsTimeToMinutes(row.t));
        if (depMs < nowMs) continue;
        const destStopId = formatNamespacedStopId(SIFERRY_AGENCY_ID, row.dest);
        if (destinationStopId && destStopId !== destinationStopId) continue;
        const arrMs = nyServiceDayMinutesToUtcMs(ymd, gtfsTimeToMinutes(row.arr));
        found.push({
          tripId: row.tripId,
          stopId: terminal.stopId,
          destinationStopId: destStopId,
          departureTime: new Date(depMs).toISOString(),
          arrivalTime: new Date(arrMs).toISOString(),
          serviceId,
          serviceDate: ymd,
        });
      }
    }
  }

  found.sort(
    (a, b) =>
      a.departureTime.localeCompare(b.departureTime) ||
      a.tripId.localeCompare(b.tripId),
  );
  return found.slice(0, limit);
}
