import { describe, expect, it } from "vitest";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";
import {
  activeServiceIdsForDate,
  computeRouteStatusFromBundle,
  nyParts,
  serviceSpanMinutes,
} from "../src/gtfs/route-status-core";
import { formatMinutesAmPm, gtfsTimeToMinutes } from "../src/gtfs/time";

const testBundle: GtfsScheduleBundle = {
  builtAt: "2020-01-01",
  sourceUrl: "test",
  calendars: {
    WEEKDAY: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false,
      startDate: "20250101",
      endDate: "20251231",
    },
    WEEKEND: {
      monday: false,
      tuesday: false,
      wednesday: false,
      thursday: false,
      friday: false,
      saturday: true,
      sunday: true,
      startDate: "20250101",
      endDate: "20251231",
    },
  },
  calendarDates: [
    { date: "20250704", serviceId: "WEEKDAY", exceptionType: 2 },
    { date: "20251127", serviceId: "WEEKEND", exceptionType: 1 },
  ],
  routes: {
    SIM_TEST: {
      routeId: "SIM_TEST",
      windows: [
        {
          serviceId: "WEEKDAY",
          directionId: 0,
          firstDeparture: "05:52:00",
          lastDeparture: "25:10:00",
        },
        {
          serviceId: "WEEKEND",
          directionId: 0,
          firstDeparture: "07:00:00",
          lastDeparture: "20:30:00",
        },
      ],
    },
  },
};

describe("gtfsTimeToMinutes", () => {
  it("handles after-midnight departure times", () => {
    expect(gtfsTimeToMinutes("25:10:00")).toBe(25 * 60 + 10);
    expect(formatMinutesAmPm(25 * 60 + 10)).toBe("1:10 AM");
  });
});

describe("activeServiceIdsForDate", () => {
  it("respects weekday calendars", () => {
    const ids = activeServiceIdsForDate(testBundle, "20250303", "Mon");
    expect(ids.has("WEEKDAY")).toBe(true);
    expect(ids.has("WEEKEND")).toBe(false);
  });

  it("applies calendar_dates removals and additions", () => {
    const july4 = activeServiceIdsForDate(testBundle, "20250704", "Fri");
    expect(july4.has("WEEKDAY")).toBe(false);

    const thanksgiving = activeServiceIdsForDate(
      testBundle,
      "20251127",
      "Thu",
    );
    expect(thanksgiving.has("WEEKEND")).toBe(true);
  });
});

describe("serviceSpanMinutes", () => {
  it("merges directions for active service", () => {
    const span = serviceSpanMinutes(testBundle.routes.SIM_TEST.windows);
    expect(span?.first).toBe(gtfsTimeToMinutes("05:52:00"));
    expect(span?.last).toBe(gtfsTimeToMinutes("25:10:00"));
  });
});

describe("computeRouteStatusFromBundle", () => {
  it("marks running between first and after-midnight last trip", () => {
    const now = new Date("2025-03-03T20:30:00-05:00");
    const status = computeRouteStatusFromBundle(testBundle, "SIM_TEST", now);
    expect(status.running).toBe(true);
    expect(status.firstBusLabel).toBeNull();
  });

  it("labels next first-bus before service starts", () => {
    const now = new Date("2025-03-03T04:30:00-05:00");
    const status = computeRouteStatusFromBundle(testBundle, "SIM_TEST", now);
    expect(status.running).toBe(false);
    expect(status.firstBusLabel).toBe("5:52 AM");
  });

  it("is still running after midnight while last night's trips are out", () => {
    // Friday's last departure is 25:10 (1:10 AM Saturday). Saturday service only
    // starts at 7:00 AM, so only yesterday's window can say it's running.
    const status = computeRouteStatusFromBundle(
      testBundle,
      "SIM_TEST",
      new Date("2025-03-08T00:30:00-05:00"),
    );
    expect(status.running).toBe(true);
    expect(status.firstBusLabel).toBeNull();

    const lastCall = computeRouteStatusFromBundle(
      testBundle,
      "SIM_TEST",
      new Date("2025-03-08T01:05:00-05:00"),
    );
    expect(lastCall.running).toBe(true);
  });

  it("says not running once last night's last trip has finished", () => {
    const status = computeRouteStatusFromBundle(
      testBundle,
      "SIM_TEST",
      new Date("2025-03-08T01:30:00-05:00"),
    );
    expect(status.running).toBe(false);
    expect(status.firstBusLabel).toBe("7:00 AM");
  });

  it("does not count yesterday's service when yesterday had none", () => {
    // Monday 00:30: Sunday's weekend window ends 20:30, nothing runs overnight.
    const status = computeRouteStatusFromBundle(
      testBundle,
      "SIM_TEST",
      new Date("2025-03-03T00:30:00-05:00"),
    );
    expect(status.running).toBe(false);
    expect(status.firstBusLabel).toBe("5:52 AM");
  });

  it("follows calendar exceptions for yesterday (July 4 had no weekday service)", () => {
    // 20250704 removes WEEKDAY, so Saturday 00:30 July 5 has no late trips.
    const status = computeRouteStatusFromBundle(
      testBundle,
      "SIM_TEST",
      new Date("2025-07-05T00:30:00-04:00"),
    );
    expect(status.running).toBe(false);
  });

  it("uses America/New_York for nyParts across DST boundaries", () => {
    const springForward = new Date("2025-03-09T07:30:00Z");
    const { ymd, minutes } = nyParts(springForward);
    expect(ydmLengthOk(ymd)).toBe(true);
    expect(minutes).toBeGreaterThanOrEqual(0);
  });
});

function ydmLengthOk(ymd: string) {
  return ymd.length === 8 && /^\d{8}$/.test(ymd);
}