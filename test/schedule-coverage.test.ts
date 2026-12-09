import { describe, expect, it } from "vitest";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";
import {
  isScheduleReliableForDate,
  scheduleCoversDaysAhead,
  scheduleCoverageFromBundle,
} from "../src/gtfs/schedule-coverage";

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
  it("treats dates after 2026-12-31 weekday coverage as stale", async () => {
    const { gtfsSchedule } = await import("../src/gtfs/schedule-data");
    const afterEnd = new Date("2027-01-03T17:00:00.000Z");
    expect(isScheduleReliableForDate(gtfsSchedule, afterEnd)).toBe(false);
  });
});