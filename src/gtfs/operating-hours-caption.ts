import type { GtfsCalendar, GtfsScheduleBundle, RouteWindow } from "./schedule-data";
import {
  formatClock12h,
  formatMinutesAmPm,
  gtfsTimeToMinutes,
  minutesOnServiceDay,
} from "./time";

/** Minimum gap (minutes) between clusters to show a peak split (e.g. AM & PM). */
const PEAK_GAP_MINUTES = 120;

/** Merge overlaps/adjacent direction windows closer than this (minutes). */
const ADJACENT_MERGE_MINUTES = 20;

/**
 * Overnight gap (last trip past midnight to first trip next morning) must be at most
 * this long to label service as "24 hrs".
 */
const MAX_24H_OVERNIGHT_GAP_MINUTES = 60;

const LABEL_24_HRS = "24 hrs";

export type OperatingHoursDayMask = {
  monday: boolean;
  tuesday: boolean;
  wednesday: boolean;
  thursday: boolean;
  friday: boolean;
  saturday: boolean;
  sunday: boolean;
};

export type OperatingHoursSegment = {
  dayLabel: string;
  timesLabel: string;
};

type TimeInterval = { start: number; end: number };

function isRecurringCalendar(cal: GtfsCalendar): boolean {
  return cal.startDate < cal.endDate;
}

/** A calendar with no operating days is exception-only and has no day label. */
export function calendarHasOperatingDays(cal: GtfsCalendar): boolean {
  return (
    cal.monday ||
    cal.tuesday ||
    cal.wednesday ||
    cal.thursday ||
    cal.friday ||
    cal.saturday ||
    cal.sunday
  );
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

/** Minutes between last departure after midnight and first departure the next morning. */
function overnightGapMinutes(start: number, end: number): number {
  const day = 24 * 60;
  if (end - start >= day) return 0;
  if (end < day) return Number.POSITIVE_INFINITY;
  return start + day - end;
}

export function isContinuous24HourCoverage(intervals: TimeInterval[]): boolean {
  const merged = mergeAdjacentIntervals(intervals);
  if (merged.length !== 1) return false;
  const { start, end } = merged[0];
  if (start > 5 * 60) return false;
  if (end < 24 * 60) return false;
  return overnightGapMinutes(start, end) <= MAX_24H_OVERNIGHT_GAP_MINUTES;
}

function formatRangeCompact(start: number, end: number): string {
  if (end >= 24 * 60 || end < start) {
    return `${formatMinutesAmPm(start)}–${formatMinutesAmPm(end)}`;
  }
  const startClock = minutesOnServiceDay(start);
  const endClock = minutesOnServiceDay(end);
  const startPm = startClock >= 12 * 60;
  const endPm = endClock >= 12 * 60;
  if (startPm === endPm) {
    const mer = startPm ? "PM" : "AM";
    return `${formatClock12h(start, { omitMeridiem: true })}–${formatClock12h(end, { omitMeridiem: true })} ${mer}`;
  }
  return `${formatMinutesAmPm(start)}–${formatMinutesAmPm(end)}`;
}

export function formatTimeIntervalsCaption(intervals: TimeInterval[]): string {
  if (isContinuous24HourCoverage(intervals)) return LABEL_24_HRS;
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
  return directionId === undefined
    ? route.windows
    : route.windows.filter((w) => w.directionId === directionId);
}

type HoursGroup = {
  mask: OperatingHoursDayMask;
  windows: RouteWindow[];
};

/** Group all depot service windows by calendar day pattern, then merge intervals. */
function buildHoursGroups(
  bundle: GtfsScheduleBundle,
  windows: RouteWindow[],
): HoursGroup[] {
  const byDayMask = new Map<string, HoursGroup>();

  const byService = new Map<string, RouteWindow[]>();
  for (const w of windows) {
    const list = byService.get(w.serviceId) ?? [];
    list.push(w);
    byService.set(w.serviceId, list);
  }

  for (const [serviceId, serviceWindows] of byService) {
    const cal = bundle.calendars[serviceId];
    if (!cal || !isRecurringCalendar(cal) || !calendarHasOperatingDays(cal)) {
      continue;
    }
    const mask = maskFromCalendar(cal);
    const key = maskKey(mask);
    const bucket = byDayMask.get(key);
    if (bucket) {
      bucket.windows.push(...serviceWindows);
    } else {
      byDayMask.set(key, { mask, windows: [...serviceWindows] });
    }
  }

  return [...byDayMask.values()];
}

function combineSegmentsByTimes(
  segments: OperatingHoursSegment[],
): OperatingHoursSegment[] {
  const byTimes = new Map<string, string[]>();
  for (const seg of segments) {
    const days = byTimes.get(seg.timesLabel) ?? [];
    days.push(seg.dayLabel);
    byTimes.set(seg.timesLabel, days);
  }
  const merged: OperatingHoursSegment[] = [];
  for (const [timesLabel, dayLabels] of byTimes) {
    const uniqueDays = [...new Set(dayLabels)];
    merged.push({
      dayLabel: uniqueDays.join(" & "),
      timesLabel,
    });
  }
  return merged;
}

function dayLabelSortKey(label: string): number {
  if (label === "Daily") return 0;
  if (label === "Weekdays") return 1;
  if (label === "Mon–Sat") return 2;
  if (label === "Weekends") return 3;
  if (label === "Sat") return 4;
  if (label === "Sun") return 5;
  return 6;
}

function segmentsCoverFullWeek(segments: OperatingHoursSegment[]): boolean {
  const days = new Set<string>();
  for (const seg of segments) {
    for (const part of seg.dayLabel.split(" & ")) {
      days.add(part.trim());
    }
  }
  return days.has("Weekdays") && days.has("Sat") && days.has("Sun");
}

function finalizeSegments(segments: OperatingHoursSegment[]): OperatingHoursSegment[] {
  if (!segments.length) return segments;

  const all24 = segments.every((s) => s.timesLabel === LABEL_24_HRS);
  if (all24) {
    if (segments.length === 1 && segments[0].dayLabel === "Daily") {
      return [{ dayLabel: "Daily", timesLabel: "24/7" }];
    }
    if (segmentsCoverFullWeek(segments)) {
      return [{ dayLabel: "Daily", timesLabel: "24/7" }];
    }
  }

  return segments;
}

export function routeOperatingHoursSegments(
  bundle: GtfsScheduleBundle,
  routeShortName: string,
  directionId?: number,
): OperatingHoursSegment[] | null {
  const windows = windowsForRoute(bundle, routeShortName, directionId);
  if (!windows.length) return null;

  const groups = buildHoursGroups(bundle, windows);
  if (!groups.length) return null;

  let segments: OperatingHoursSegment[] = groups
    .map((g) => {
      const intervals = intervalsFromWindows(g.windows);
      const timesLabel = formatTimeIntervalsCaption(intervals);
      if (!timesLabel) return null;
      return {
        dayLabel: formatOperatingDayLabel(g.mask),
        timesLabel,
      };
    })
    .filter((s): s is OperatingHoursSegment => s !== null)
    .sort(
      (a, b) =>
        dayLabelSortKey(a.dayLabel) - dayLabelSortKey(b.dayLabel) ||
        a.dayLabel.localeCompare(b.dayLabel),
    );

  segments = combineSegmentsByTimes(segments);
  segments.sort(
    (a, b) =>
      dayLabelSortKey(a.dayLabel) - dayLabelSortKey(b.dayLabel) ||
      a.dayLabel.localeCompare(b.dayLabel),
  );

  segments = finalizeSegments(segments);

  // Never repeat the same day label
  const seenDays = new Set<string>();
  segments = segments.filter((s) => {
    if (seenDays.has(s.dayLabel)) return false;
    seenDays.add(s.dayLabel);
    return true;
  });

  return segments.length ? segments : null;
}

export function segmentsToCaption(segments: OperatingHoursSegment[]): string {
  return segments
    .map((s) => `${s.dayLabel} · ${s.timesLabel}`)
    .join(" · ");
}

/**
 * Human-readable operating hours for a route from committed GTFS schedule windows,
 * e.g. "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM".
 */
export function formatRouteOperatingHoursCaption(
  bundle: GtfsScheduleBundle,
  routeShortName: string,
  directionId?: number,
): string | null {
  const segments = routeOperatingHoursSegments(bundle, routeShortName, directionId);
  if (!segments?.length) return null;
  return segmentsToCaption(segments);
}