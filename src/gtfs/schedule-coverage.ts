import type { GtfsScheduleBundle } from "./schedule-data";
import { dateAddDaysYmd, nyParts } from "./route-status-core";

export type ScheduleCoverage = {
  builtAt: string;
  /** Latest YYYYMMDD the static feed can describe service for. */
  coverageEndYmd: string;
  /** Earliest YYYYMMDD in calendar.txt ranges. */
  coverageStartYmd: string;
};

const coverageByBundle = new WeakMap<GtfsScheduleBundle, ScheduleCoverage>();

export function scheduleCoverageFromBundle(
  bundle: GtfsScheduleBundle,
): ScheduleCoverage {
  const cached = coverageByBundle.get(bundle);
  if (cached) return cached;
  let coverageStartYmd = "99991231";
  let coverageEndYmd = "00000101";
  for (const cal of Object.values(bundle.calendars)) {
    if (cal.startDate < coverageStartYmd) coverageStartYmd = cal.startDate;
    if (cal.endDate > coverageEndYmd) coverageEndYmd = cal.endDate;
  }
  for (const ex of bundle.calendarDates) {
    if (ex.exceptionType === 1) {
      if (ex.date > coverageEndYmd) coverageEndYmd = ex.date;
      if (ex.date < coverageStartYmd) coverageStartYmd = ex.date;
    }
  }
  const coverage = {
    builtAt: bundle.builtAt,
    coverageStartYmd,
    coverageEndYmd,
  };
  coverageByBundle.set(bundle, coverage);
  return coverage;
}

/** Static schedules describe today (NY) within the committed calendar range. */
export function isScheduleReliableForDate(
  bundle: GtfsScheduleBundle,
  now: Date = new Date(),
): boolean {
  const { ymd } = nyParts(now);
  const { coverageStartYmd, coverageEndYmd } = scheduleCoverageFromBundle(bundle);
  return ymd >= coverageStartYmd && ymd <= coverageEndYmd;
}

/** Refresh gate: feed should cover at least this many NY calendar days from `now`. */
export function scheduleCoversDaysAhead(
  bundle: GtfsScheduleBundle,
  now: Date,
  daysAhead: number,
): boolean {
  const { ymd } = nyParts(now);
  const needThrough = dateAddDaysYmd(ymd, daysAhead);
  const { coverageEndYmd } = scheduleCoverageFromBundle(bundle);
  return coverageEndYmd >= needThrough;
}

export function scheduleCoverageForApi(bundle: GtfsScheduleBundle, now: Date) {
  const cov = scheduleCoverageFromBundle(bundle);
  return {
    ...cov,
    scheduleReliable: isScheduleReliableForDate(bundle, now),
  };
}