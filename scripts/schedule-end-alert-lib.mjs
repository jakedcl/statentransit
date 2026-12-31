/**
 * Flag an agency whose committed schedule ends within a week and has no later
 * replacement in the same files. Covered by test/schedule-end-alert.test.ts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addDaysYmd, nyYmd } from "./gtfs-period-merge.mjs";

export const SCHEDULE_END_ALERT_DAYS = 7;
export const SCHEDULE_END_ALERT_TITLE = "Schedule coverage ending soon";

function readJson(root, rel) {
  return JSON.parse(readFileSync(join(root, rel), "utf8"));
}

function maxYmd(values) {
  let max = "";
  for (const value of values) {
    if (typeof value === "string" && value > max) max = value;
  }
  return max || null;
}

function dashed(ymd) {
  if (!ymd || ymd.length !== 8) return ymd ?? "unknown";
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

function compactYmd(value) {
  if (!value) return null;
  const digits = String(value).replaceAll("-", "");
  return /^\d{8}$/.test(digits) ? digits : null;
}

/** Latest SIM service day the stop pages can show, from the committed schedule. */
export function simScheduleEndYmd(root) {
  const schedule = readJson(root, "src/data/gtfs-schedule.json");
  const ends = [];
  for (const cal of Object.values(schedule.calendars ?? {})) {
    if (cal?.endDate) ends.push(cal.endDate);
  }
  for (const row of schedule.calendarDates ?? []) {
    if (row?.exceptionType === 1 && row.date) ends.push(row.date);
  }
  return maxYmd(ends);
}

function ferryEndYmd(root, scheduleRel) {
  const schedule = readJson(root, scheduleRel);
  // Feed end, not calendar rows: SI Ferry calendars can run past feed_info.
  return compactYmd(schedule.feedEndDate);
}

export function agencyScheduleEnds(root) {
  return [
    {
      id: "mta-nyct-sim",
      name: "SIM",
      endYmd: simScheduleEndYmd(root),
    },
    {
      id: "nyc-dot-siferry",
      name: "SI Ferry",
      endYmd: ferryEndYmd(root, "src/data/agencies/nyc-dot-siferry-schedule.json"),
    },
    {
      id: "nyc-ferry",
      name: "NYC Ferry",
      endYmd: ferryEndYmd(root, "src/data/agencies/nyc-ferry-schedule.json"),
    },
  ];
}

/**
 * An agency needs a replacement when its last covered day is today or within
 * `days` NY calendar days, or already past.
 */
export function agenciesEndingSoon(input) {
  const {
    root,
    now = new Date(),
    days = SCHEDULE_END_ALERT_DAYS,
  } = input;
  const today = nyYmd(now);
  const horizon = addDaysYmd(today, days);
  return agencyScheduleEnds(root)
    .map((agency) => {
      const endYmd = agency.endYmd;
      const endingSoon = !endYmd || endYmd <= horizon;
      return { ...agency, today, horizon, endingSoon };
    })
    .filter((agency) => agency.endingSoon);
}

export function scheduleEndAlertBody(agencies, { today, days = SCHEDULE_END_ALERT_DAYS } = {}) {
  const lines = [
    `One or more SimBus schedules end within ${days} days and the committed data has no later replacement.`,
    "",
    today ? `Checked for New York date ${dashed(today)}.` : null,
    "",
    "| Agency | Schedule ends |",
    "|---|---|",
    ...agencies.map((agency) => `| ${agency.name} | ${dashed(agency.endYmd)} |`),
    "",
    "Refresh the feed that is about to expire. SIM refreshes merge themselves when validation passes; ferry refreshes wait for review.",
  ].filter((line) => line !== null);
  return lines.join("\n");
}
