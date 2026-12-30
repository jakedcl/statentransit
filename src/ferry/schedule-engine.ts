import { formatNamespacedStopId, parseNamespacedStopId } from "../gtfs/agency-types";
import {
  activeServiceIdsForDate,
  dateAddDaysYmd,
  nyParts,
  nyServiceDayMinutesToUtcMs,
  weekdayShortForYmd,
} from "../gtfs/route-status-core";
import type { GtfsCalendar, GtfsScheduleBundle } from "../gtfs/schedule-data";
import { gtfsTimeToMinutes } from "../gtfs/time";

export type ScheduleEngineStop = {
  stopId: string;
  localStopId: string;
  name: string;
};

export type ScheduleEngineRow = {
  t: string;
  tripId: string;
  arr: string;
  dest: string;
  routeId?: string;
  headsign?: string;
  directionId?: number;
};

export type ScheduleEngineBundle = {
  agencyId: string;
  calendars: Record<string, GtfsCalendar>;
  calendarDates: Array<{
    date: string;
    serviceId: string;
    exceptionType: 1 | 2;
  }>;
  stops: ScheduleEngineStop[];
  departures: Record<string, Record<string, ScheduleEngineRow[]>>;
};

export type ScheduleEngineDeparture = {
  tripId: string;
  stopId: string;
  destinationStopId: string;
  departureTime: string;
  arrivalTime: string;
  serviceId: string;
  serviceDate: string;
  routeId: string | null;
  headsign: string | null;
  directionId: number | null;
};

const LOOKAHEAD_DAYS = 3;

function asCalendarBundle(schedule: ScheduleEngineBundle): GtfsScheduleBundle {
  return {
    builtAt: "",
    sourceUrl: "",
    calendars: schedule.calendars,
    calendarDates: schedule.calendarDates,
    routes: {},
  };
}

export function scheduleEngineStop(
  schedule: ScheduleEngineBundle,
  stopId: string,
): ScheduleEngineStop | null {
  const parsed = parseNamespacedStopId(stopId);
  if (parsed.agencyId !== schedule.agencyId) return null;
  return schedule.stops.find((s) => s.localStopId === parsed.localStopId) ?? null;
}

/**
 * Next `limit` scheduled departures from `stopId` at or after `at`.
 * Calendars and calendar_dates apply on the America/New_York service date.
 * Times stay on that service day (including GTFS clocks past 24:00).
 */
export function nextScheduleDepartures(
  schedule: ScheduleEngineBundle,
  stopId: string,
  at: Date,
  limit: number,
  destinationStopId?: string | null,
): ScheduleEngineDeparture[] {
  if (limit <= 0) return [];
  const stop = scheduleEngineStop(schedule, stopId);
  if (!stop) return [];

  const calendarBundle = asCalendarBundle(schedule);
  const nowMs = at.getTime();
  const today = nyParts(at).ymd;
  const found: ScheduleEngineDeparture[] = [];

  for (let offset = 0; offset <= LOOKAHEAD_DAYS; offset++) {
    const ymd = dateAddDaysYmd(today, offset);
    const weekday = weekdayShortForYmd(ymd);
    const services = activeServiceIdsForDate(calendarBundle, ymd, weekday);
    // One timezone conversion per service day; row clocks are minute offsets.
    const dayOriginMs = nyServiceDayMinutesToUtcMs(ymd, 0);
    for (const serviceId of services) {
      const rows = schedule.departures[serviceId]?.[stop.localStopId] ?? [];
      for (const row of rows) {
        const depMs = dayOriginMs + gtfsTimeToMinutes(row.t) * 60_000;
        if (depMs < nowMs) continue;
        const destStopId = formatNamespacedStopId(schedule.agencyId, row.dest);
        if (destinationStopId && destStopId !== destinationStopId) continue;
        const arrMs = dayOriginMs + gtfsTimeToMinutes(row.arr) * 60_000;
        found.push({
          tripId: row.tripId,
          stopId: stop.stopId,
          destinationStopId: destStopId,
          departureTime: new Date(depMs).toISOString(),
          arrivalTime: new Date(arrMs).toISOString(),
          serviceId,
          serviceDate: ymd,
          routeId: row.routeId ?? null,
          headsign: row.headsign ?? null,
          directionId: row.directionId ?? null,
        });
      }
    }
    if (found.length >= limit) break;
  }

  found.sort(
    (a, b) =>
      a.departureTime.localeCompare(b.departureTime) ||
      a.tripId.localeCompare(b.tripId),
  );
  return found.slice(0, limit);
}
