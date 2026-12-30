import type { GtfsScheduleBundle, RouteWindow } from "./schedule-data";
import { formatMinutesAmPm, gtfsTimeToMinutes } from "./time";

const TZ = "America/New_York";

export type RouteStatus = {
  shortName: string;
  running: boolean;
  firstBusLabel: string | null;
  todayFirstMinutes: number | null;
  todayLastMinutes: number | null;
};

export function nyParts(date: Date) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value]),
  );
  const ymd = `${parts.year}${parts.month}${parts.day}`;
  const minutes =
    Number(parts.hour) * 60 + Number(parts.minute) + Number(parts.second) / 60;
  return {
    ymd,
    weekday: parts.weekday as string,
    minutes,
  };
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * Instant of `minutes` after the GTFS service-day origin for `ymd`.
 * Origin is noon America/New_York minus 12h (local midnight except on DST days).
 */
export function nyServiceDayMinutesToUtcMs(ymd: string, minutes: number): number {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  // Probe mid-afternoon UTC: DST switches at 2am local, so the offset there is
  // the offset at local noon.
  const probeLocal = nyParts(new Date(Date.UTC(y, m, d, 16)));
  const offsetMs = (probeLocal.minutes - 16 * 60) * MINUTE_MS;
  const origin = Date.UTC(y, m, d, 12) - offsetMs - 12 * HOUR_MS;
  return origin + minutes * MINUTE_MS;
}

export function dateAddDaysYmd(ymd: string, delta: number): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

export function weekdayShortForYmd(ymd: string): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const probe = new Date(Date.UTC(y, m, d, 12));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    weekday: "short",
  }).format(probe);
}

type DayKey =
  | "sunday"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday";

const WEEKDAY_MAP: Record<string, DayKey> = {
  Sun: "sunday",
  Mon: "monday",
  Tue: "tuesday",
  Wed: "wednesday",
  Thu: "thursday",
  Fri: "friday",
  Sat: "saturday",
};

export function activeServiceIdsForDate(
  bundle: GtfsScheduleBundle,
  ymd: string,
  weekday: string,
): Set<string> {
  const active = new Set<string>();
  for (const [serviceId, cal] of Object.entries(bundle.calendars)) {
    if (ymd < cal.startDate || ymd > cal.endDate) continue;
    const dayKey = WEEKDAY_MAP[weekday];
    if (dayKey && cal[dayKey]) active.add(serviceId);
  }
  for (const ex of bundle.calendarDates) {
    if (ex.date !== ymd) continue;
    if (ex.exceptionType === 1) active.add(ex.serviceId);
    else active.delete(ex.serviceId);
  }
  return active;
}

function windowsForActiveService(
  windows: RouteWindow[],
  serviceIds: Set<string>,
): RouteWindow[] {
  return windows.filter((w) => serviceIds.has(w.serviceId));
}

export function serviceSpanMinutes(windows: RouteWindow[]): {
  first: number;
  last: number;
} | null {
  if (!windows.length) return null;
  let first = Infinity;
  let last = -Infinity;
  for (const w of windows) {
    const f = gtfsTimeToMinutes(w.firstDeparture);
    const l = gtfsTimeToMinutes(w.lastDeparture);
    if (f < first) first = f;
    if (l > last) last = l;
  }
  return { first, last };
}

function formatFirstBusLabel(
  firstMinutes: number,
  targetYmd: string,
  todayYmd: string,
  targetWeekday: string,
): string {
  const time = formatMinutesAmPm(firstMinutes);
  if (targetYmd === todayYmd) return time;
  const tomorrow = dateAddDaysYmd(todayYmd, 1);
  if (targetYmd === tomorrow) return `${time} tomorrow`;
  return `${targetWeekday} ${time}`;
}

export function computeRouteStatusFromBundle(
  bundle: GtfsScheduleBundle,
  shortName: string,
  now: Date = new Date(),
  directionId?: number,
): RouteStatus {
  const route = bundle.routes[shortName];
  if (!route) {
    return {
      shortName,
      running: false,
      firstBusLabel: null,
      todayFirstMinutes: null,
      todayLastMinutes: null,
    };
  }

  const routeWindows =
    directionId === undefined
      ? route.windows
      : route.windows.filter((w) => w.directionId === directionId);

  const { ymd, weekday, minutes: nowMinutes } = nyParts(now);
  const todayServices = activeServiceIdsForDate(bundle, ymd, weekday);
  const todayWindows = windowsForActiveService(routeWindows, todayServices);
  const span = serviceSpanMinutes(todayWindows);

  // GTFS times run past 24:00 on the day service started (SIM33C: "26:33"), so
  // at 1:00 AM Saturday Friday's buses may still be out. Yesterday's service day
  // is running when now, counted in minutes since yesterday's midnight, is still
  // inside its first-to-last window.
  const yesterdayYmd = dateAddDaysYmd(ymd, -1);
  const yesterdayServices = activeServiceIdsForDate(
    bundle,
    yesterdayYmd,
    weekdayShortForYmd(yesterdayYmd),
  );
  const yesterdaySpan = serviceSpanMinutes(
    windowsForActiveService(routeWindows, yesterdayServices),
  );
  const sinceYesterdayMidnight = nowMinutes + 24 * 60;
  if (
    yesterdaySpan &&
    sinceYesterdayMidnight >= yesterdaySpan.first &&
    sinceYesterdayMidnight <= yesterdaySpan.last
  ) {
    return {
      shortName,
      running: true,
      firstBusLabel: null,
      todayFirstMinutes: span?.first ?? null,
      todayLastMinutes: span?.last ?? null,
    };
  }

  if (span && nowMinutes >= span.first && nowMinutes <= span.last) {
    return {
      shortName,
      running: true,
      firstBusLabel: null,
      todayFirstMinutes: span.first,
      todayLastMinutes: span.last,
    };
  }

  if (span && nowMinutes < span.first) {
    return {
      shortName,
      running: false,
      firstBusLabel: formatFirstBusLabel(span.first, ymd, ymd, weekday),
      todayFirstMinutes: span.first,
      todayLastMinutes: span.last,
    };
  }

  const startOffset = span && nowMinutes > span.last ? 1 : 0;
  for (let dayOffset = startOffset; dayOffset < 14; dayOffset++) {
    const dayYmd = dateAddDaysYmd(ymd, dayOffset);
    const dayWeekday = weekdayShortForYmd(dayYmd);
    const services = activeServiceIdsForDate(bundle, dayYmd, dayWeekday);
    const wins = windowsForActiveService(routeWindows, services);
    const nextSpan = serviceSpanMinutes(wins);
    if (!nextSpan) continue;

    return {
      shortName,
      running: false,
      firstBusLabel: formatFirstBusLabel(
        nextSpan.first,
        dayYmd,
        ymd,
        dayWeekday,
      ),
      todayFirstMinutes: span?.first ?? null,
      todayLastMinutes: span?.last ?? null,
    };
  }

  return {
    shortName,
    running: false,
    firstBusLabel: null,
    todayFirstMinutes: span?.first ?? null,
    todayLastMinutes: span?.last ?? null,
  };
}

export function computeAllRouteStatusesFromBundle(
  bundle: GtfsScheduleBundle,
  shortNames: string[],
  now: Date = new Date(),
  directionId?: number,
): RouteStatus[] {
  return shortNames.map((s) =>
    computeRouteStatusFromBundle(bundle, s, now, directionId),
  );
}