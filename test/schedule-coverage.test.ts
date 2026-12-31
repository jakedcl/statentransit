import { describe, expect, it } from "vitest";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";
import { dateAddDaysYmd } from "../src/gtfs/route-status-core";
import {
  isScheduleReliableForDate,
  scheduleCoversDaysAhead,
  scheduleCoverageFromBundle,
} from "../src/gtfs/schedule-coverage";

function utcAfternoonOn(ymd: string): Date {
  return new Date(
    `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T17:00:00.000Z`,
  );
}

const bundle: GtfsScheduleBundle = {
  builtAt: "2026-01-01T00:00:00.000Z",
  sourceUrl: "test",
  calendars: {
    WD: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false,
      startDate: "20260101",
      endDate: "20260131",
    },
  },
  calendarDates: [{ date: "20260201", serviceId: "WD", exceptionType: 1 }],
  routes: {},
};

describe("schedule coverage", () => {
  it("extends end date for added-service exceptions", () => {
    expect(scheduleCoverageFromBundle(bundle).coverageEndYmd).toBe("20260201");
  });

  it("marks dates past coverage as unreliable", () => {
    const after = new Date("2026-02-02T17:00:00.000Z");
    expect(isScheduleReliableForDate(bundle, after)).toBe(false);
  });

  it("keeps today reliable inside the calendar window", () => {
    const mid = new Date("2026-01-15T17:00:00.000Z");
    expect(isScheduleReliableForDate(bundle, mid)).toBe(true);
  });

  it("requires coverage through N NY days ahead for refresh gates", () => {
    const now = new Date("2026-01-20T17:00:00.000Z");
    expect(scheduleCoversDaysAhead(bundle, now, 14)).toBe(false);
    expect(scheduleCoversDaysAhead(bundle, now, 5)).toBe(true);
  });
});

describe("expired committed feed (regression)", () => {
  it("treats dates after committed coverage as stale", async () => {
    const { gtfsSchedule } = await import("../src/gtfs/schedule-data");
    const { coverageEndYmd } = scheduleCoverageFromBundle(gtfsSchedule);
    const afterEnd = utcAfternoonOn(dateAddDaysYmd(coverageEndYmd, 1));
    expect(isScheduleReliableForDate(gtfsSchedule, afterEnd)).toBe(false);
  });
});