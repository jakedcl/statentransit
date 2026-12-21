import type { GtfsCalendar, GtfsScheduleBundle, RouteWindow } from "./schedule-data";
import { formatMinutesAmPm, gtfsTimeToMinutes } from "./time";

/** Minimum gap (minutes) between clusters to show a peak split (e.g. AM & PM). */
const PEAK_GAP_MINUTES = 120;

/** Merge overlaps/adjacent direction windows closer than this (minutes). */
const ADJACENT_MERGE_MINUTES = 20;

export type OperatingHoursDayMask = {
  monday: boolean;
  tuesday: boolean;
  wednesday: boolean;
  thursday: boolean;
  friday: boolean;
  saturday: boolean;
  sunday: boolean;
};

type TimeInterval = { start: number; end: number };

function isRecurringCalendar(cal: GtfsCalendar): boolean {
  return cal.startDate < cal.endDate;
}

function maskFromCalendar(cal: GtfsCalendar): OperatingHoursDayMask {
  return {
    monday: cal.monday,
    tuesday: cal.tuesday,
    wednesday: cal.wednesday,
    thursday: cal.thursday,
    friday: cal.friday,
    saturday: cal.saturday,
    sunday: cal.sunday,
  };
}

function maskKey(mask: OperatingHoursDayMask): string {
  return [
    mask.monday ? 1 : 0,
    mask.tuesday ? 1 : 0,
    mask.wednesday ? 1 : 0,
    mask.thursday ? 1 : 0,
    mask.friday ? 1 : 0,
    mask.saturday ? 1 : 0,
    mask.sunday ? 1 : 0,
  ].join("");
}

function unionMask(
  a: OperatingHoursDayMask,
  b: OperatingHoursDayMask,
): OperatingHoursDayMask {
  return {
    monday: a.monday || b.monday,
    tuesday: a.tuesday || b.tuesday,
    wednesday: a.wednesday || b.wednesday,
    thursday: a.thursday || b.thursday,
    friday: a.friday || b.friday,
    saturday: a.saturday || b.saturday,
    sunday: a.sunday || b.sunday,
  };
}

export function formatOperatingDayLabel(mask: OperatingHoursDayMask): string {
  const wk =
    mask.monday &&
    mask.tuesday &&
    mask.wednesday &&
    mask.thursday &&
    mask.friday;
  const sat = mask.saturday;
  const sun = mask.sunday;
  if (wk && sat && sun) return "Daily";
  if (wk && !sat && !sun) return "Weekdays";
  if (!wk && sat && sun && !mask.monday) return "Weekends";
  if (sat && !sun && !wk) return "Sat";
  if (sun && !sat && !wk) return "Sun";
  if (wk && sat && !sun) return "Mon–Sat";
  if (wk && sun && !sat) return "Mon–Fri & Sun";
  return "Scheduled";
}

function intervalsFromWindows(windows: RouteWindow[]): TimeInterval[] {
  return windows.map((w) => ({
    start: gtfsTimeToMinutes(w.firstDeparture),
    end: gtfsTimeToMinutes(w.lastDeparture),
  }));
}

function mergeAdjacentIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (!intervals.length) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: TimeInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = out[out.length - 1];
    if (cur.start <= last.end + ADJACENT_MERGE_MINUTES) {
      last.end = Math.max(last.end, cur.end);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

function clusterForDisplay(intervals: TimeInterval[]): TimeInterval[] {
  const merged = mergeAdjacentIntervals(intervals);
  if (merged.length <= 1) return merged;

  const out: TimeInterval[] = [merged[0]];
  for (let i = 1; i < merged.length; i++) {
    const prev = out[out.length - 1];
    const cur = merged[i];
    if (cur.start - prev.end >= PEAK_GAP_MINUTES) {
      out.push(cur);
    } else {
      prev.end = Math.max(prev.end, cur.end);
    }
  }
  return out;
}

function formatClockCompact(minutes: number): string {
  const dayMinutes = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  let h = Math.floor(dayMinutes / 60);
  const min = Math.round(dayMinutes % 60);
  const am = h < 12;
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  if (min === 0) return `${h} ${am ? "AM" : "PM"}`;
  return `${h}:${min.toString().padStart(2, "0")} ${am ? "AM" : "PM"}`;
}

function clockOnServiceDay(minutes: number): number {
  return ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
}

function stripMeridiem(label: string): string {
  return label.replace(/ (AM|PM)$/, "");
}

function formatRangeCompact(start: number, end: number): string {
  if (end >= 24 * 60 || end < start) {
    return `${formatMinutesAmPm(start)}–${formatMinutesAmPm(end)}`;
  }
  const startClock = clockOnServiceDay(start);
  const endClock = clockOnServiceDay(end);
  const startPm = startClock >= 12 * 60;
  const endPm = endClock >= 12 * 60;
  if (startPm === endPm) {
    const mer = startPm ? "PM" : "AM";
    return `${stripMeridiem(formatClockCompact(start))}–${stripMeridiem(formatClockCompact(end))} ${mer}`;
  }
  return `${formatMinutesAmPm(start)}–${formatMinutesAmPm(end)}`;
}

export function formatTimeIntervalsCaption(intervals: TimeInterval[]): string {
  const clusters = clusterForDisplay(intervals);
  if (!clusters.length) return "";
  return clusters.map((c) => formatRangeCompact(c.start, c.end)).join(" & ");
}

function windowsForRoute(
  bundle: GtfsScheduleBundle,
  shortName: string,
  directionId?: number,
): RouteWindow[] {
  const route = bundle.routes[shortName.trim().toUpperCase()];
  if (!route) return [];
  const windows =
    directionId === undefined
      ? route.windows
      : route.windows.filter((w) => w.directionId === directionId);
  return windows;
}

type HoursGroup = {
  mask: OperatingHoursDayMask;
  windows: RouteWindow[];
};

function buildHoursGroups(
  bundle: GtfsScheduleBundle,
  windows: RouteWindow[],
): HoursGroup[] {
  const bySignature = new Map<
    string,
    { mask: OperatingHoursDayMask; windows: RouteWindow[] }
  >();

  const byService = new Map<string, RouteWindow[]>();
  for (const w of windows) {
    const list = byService.get(w.serviceId) ?? [];
    list.push(w);
    byService.set(w.serviceId, list);
  }

  for (const [serviceId, serviceWindows] of byService) {
    const cal = bundle.calendars[serviceId];
    if (!cal || !isRecurringCalendar(cal)) continue;
    const timeCaption = formatTimeIntervalsCaption(
      intervalsFromWindows(serviceWindows),
    );
    if (!timeCaption) continue;
    const signature = `${maskKey(maskFromCalendar(cal))}\0${timeCaption}`;
    const existing = bySignature.get(signature);
    if (existing) {
      existing.windows.push(...serviceWindows);
    } else {
      bySignature.set(signature, {
        mask: maskFromCalendar(cal),
        windows: [...serviceWindows],
      });
    }
  }

  const byTime = new Map<string, HoursGroup>();
  for (const { mask, windows: svcWindows } of bySignature.values()) {
    const timeCaption = formatTimeIntervalsCaption(
      intervalsFromWindows(svcWindows),
    );
    const existing = byTime.get(timeCaption);
    if (existing) {
      existing.mask = unionMask(existing.mask, mask);
      existing.windows.push(...svcWindows);
    } else {
      byTime.set(timeCaption, { mask, windows: [...svcWindows] });
    }
  }

  return [...byTime.values()];
}

function dayLabelSortKey(label: string): number {
  switch (label) {
    case "Daily":
      return 0;
    case "Weekdays":
      return 1;
    case "Mon–Sat":
      return 2;
    case "Weekends":
      return 3;
    case "Sat":
      return 4;
    case "Sun":
      return 5;
    default:
      return 6;
  }
}

/**
 * Human-readable operating hours for a route from committed GTFS schedule windows,
 * e.g. "Weekdays · 5:15 AM–9:52 AM & 3:50–8:22 PM".
 */
export function formatRouteOperatingHoursCaption(
  bundle: GtfsScheduleBundle,
  routeShortName: string,
  directionId?: number,
): string | null {
  const windows = windowsForRoute(bundle, routeShortName, directionId);
  if (!windows.length) return null;

  const groups = buildHoursGroups(bundle, windows);
  if (!groups.length) return null;

  const segments = groups
    .map((g) => {
      const day = formatOperatingDayLabel(g.mask);
      const times = formatTimeIntervalsCaption(intervalsFromWindows(g.windows));
      return { day, times, sort: dayLabelSortKey(day) };
    })
    .filter((s) => s.times)
    .sort((a, b) => a.sort - b.sort || a.day.localeCompare(b.day));

  if (!segments.length) return null;

  const uniqueTimes = new Set(segments.map((s) => s.times));
  if (segments.length > 1 && uniqueTimes.size === 1) {
    const days = segments.map((s) => s.day).join(" & ");
    return `${days} · ${segments[0].times}`;
  }

  if (segments.length === 1) {
    return `${segments[0].day} · ${segments[0].times}`;
  }

  return segments.map((s) => `${s.day} · ${s.times}`).join(" · ");
}