import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  mergeGtfsPeriods,
  mergeSchedules,
  scheduleHasServiceOn,
  shouldKeepPreviousPeriod,
  timetableHasServiceOn,
} from "../scripts/gtfs-period-merge.mjs";
import { nextScheduledDepartures } from "../src/gtfs/timetable";
import {
  calendarHasOperatingDays,
  formatRouteOperatingHoursCaption,
} from "../src/gtfs/operating-hours-caption";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const ROOT = new URL("..", import.meta.url).pathname;

function cal( partial: Record<string, unknown>) {
  return {
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
    saturday: false,
    sunday: false,
    ...partial,
  };
}

function weekdayCal(startDate: string, endDate: string) {
  return cal({
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    startDate,
    endDate,
  });
}

/** Packed [rd, group, minutes, tripIndex] for one 7:00 departure. */
function dep(rd: number, group: number, tripIndex: number) {
  return [rd, group, 7 * 60, tripIndex];
}

function oldPeriod() {
  const schedule = {
    builtAt: "2026-12-29T18:04:28.739Z",
    sourceUrl: "https://example.test/old",
    feedStopCount: 600,
    calendars: {
      "CA_D6-Weekday-SDon": weekdayCal("20261012", "20261231"),
      "CA_D6-Saturday": cal({
        saturday: true,
        startDate: "20261017",
        endDate: "20270102",
      }),
      "CA_D6-Sunday": cal({
        sunday: true,
        startDate: "20261018",
        endDate: "20270101",
      }),
    },
    calendarDates: [
      { date: "20270101", serviceId: "CA_D6-Weekday-SDon", exceptionType: 2 },
      { date: "20270101", serviceId: "CA_D6-Sunday", exceptionType: 1 },
    ],
    routes: {
      SIM1: {
        routeId: "SIM1",
        windows: [
          {
            serviceId: "CA_D6-Weekday-SDon",
            directionId: 0,
            firstDeparture: "07:00:00",
            lastDeparture: "07:00:00",
          },
        ],
      },
    },
    stopDepartures: {},
    stops: {
      "100": { name: "Old Stop", lat: 40.6, lon: -74.1 },
    },
    routeDirectionStops: { SIM1: { 0: ["100"], 1: [] } },
    routeDirectionBoardStops: { SIM1: { 0: ["100"], 1: [] } },
    routeDirectionAlightStops: { SIM1: { 0: ["100"], 1: [] } },
    routeDirectionPatterns: {
      SIM1: { 0: [{ patternId: "old", stopIds: ["100"] }], 1: [] },
    },
  };

  const timetable = {
    v: 1,
    b: schedule.builtAt,
    r: ["SIM1"],
    g: [
      ["1111100", "20261012", "20261231", [], ["20270101"]],
      ["0000010", "20261017", "20270102", [], []],
      ["0000001", "20261018", "20270101", ["20270101"], []],
    ],
    i: ["old-weekday", "old-saturday", "old-sunday"],
    h: ["Old Weekday", "Old Saturday", "Old Sunday"],
    t: {
      "100": [dep(0, 0, 0), dep(0, 1, 1), dep(0, 2, 2)],
    },
  };

  const networkMap = {
    builtAt: schedule.builtAt,
    routeCount: 1,
    shapes: { old: [[40.6, -74.1], [40.61, -74.11]] },
    stops: { "100": ["Old Stop", 40.6, -74.1] },
    routes: { SIM1: { directions: [{ directionId: 0, shapeRef: "old", stopIds: ["100"] }] } },
    geometry: { source: "gtfs" },
  };

  return { schedule, timetable, networkMap };
}

function newPeriod({ collideServiceIds = false } = {}) {
  const weekdayId = collideServiceIds ? "CA_D6-Weekday-SDon" : "CA_A7-Weekday-SDon";
  const sundayId = collideServiceIds ? "CA_D6-Sunday" : "CA_A7-Sunday";
  const schedule = {
    builtAt: "2026-12-30T12:00:00.000Z",
    sourceUrl: "https://example.test/new",
    feedStopCount: 610,
    calendars: {
      [sundayId]: cal({
        sunday: true,
        startDate: "20270103",
        endDate: "20270321",
      }),
      [weekdayId]: weekdayCal("20270104", "20270326"),
    },
    calendarDates: [],
    routes: {
      SIM1: {
        routeId: "SIM1",
        windows: [
          {
            serviceId: weekdayId,
            directionId: 0,
            firstDeparture: "06:50:00",
            lastDeparture: "06:50:00",
          },
        ],
      },
      SIM99: {
        routeId: "SIM99",
        windows: [
          {
            serviceId: weekdayId,
            directionId: 0,
            firstDeparture: "08:00:00",
            lastDeparture: "08:00:00",
          },
        ],
      },
    },
    stopDepartures: {},
    stops: {
      "100": { name: "New Stop Name", lat: 40.7, lon: -74.2 },
      "200": { name: "Brand New Stop", lat: 40.62, lon: -74.12 },
    },
    routeDirectionStops: {
      SIM1: { 0: ["200"], 1: [] },
      SIM99: { 0: ["200"], 1: [] },
    },
    routeDirectionBoardStops: {
      SIM1: { 0: ["200"], 1: [] },
      SIM99: { 0: ["200"], 1: [] },
    },
    routeDirectionAlightStops: {
      SIM1: { 0: ["200"], 1: [] },
      SIM99: { 0: ["200"], 1: [] },
    },
    routeDirectionPatterns: {
      SIM1: { 0: [{ patternId: "new", stopIds: ["200"] }], 1: [] },
      SIM99: { 0: [{ patternId: "sim99", stopIds: ["200"] }], 1: [] },
    },
  };

  const timetable = {
    v: 1,
    b: schedule.builtAt,
    r: ["SIM1", "SIM99"],
    g: [
      ["0000001", "20270103", "20270321", [], []],
      ["1111100", "20270104", "20270326", [], []],
    ],
    i: ["new-sunday", "new-weekday"],
    h: ["New Sunday", "New Weekday"],
    t: {
      "100": [dep(0, 0, 0), dep(0, 1, 1)],
      "200": [dep(2, 1, 1)],
    },
  };

  const networkMap = {
    builtAt: schedule.builtAt,
    routeCount: 2,
    shapes: {
      neu: [[40.7, -74.2], [40.71, -74.21]],
      sim99: [[40.62, -74.12], [40.63, -74.13]],
    },
    stops: {
      "100": ["New Stop Name", 40.7, -74.2],
      "200": ["Brand New Stop", 40.62, -74.12],
    },
    routes: {
      SIM1: { directions: [{ directionId: 0, shapeRef: "neu", stopIds: ["200"] }] },
      SIM99: { directions: [{ directionId: 0, shapeRef: "sim99", stopIds: ["200"] }] },
    },
    geometry: { source: "mta" },
  };

  return { schedule, timetable, networkMap };
}

function mergeToday(todayYmd: string, collideServiceIds = false) {
  const previous = oldPeriod();
  const next = newPeriod({ collideServiceIds });
  return mergeGtfsPeriods({
    previousSchedule: previous.schedule,
    previousTimetable: previous.timetable,
    previousNetworkMap: previous.networkMap,
    nextSchedule: next.schedule,
    nextTimetable: next.timetable,
    nextNetworkMap: next.networkMap,
    todayYmd,
  });
}

describe("SIM period merge", () => {
  it("keeps service on Jan 1, 2, 3 and 4 when the new feed starts Jan 3", () => {
    const merged = mergeToday("20261230");
    expect(merged.keptPrevious).toBe(true);
    for (const ymd of ["20270101", "20270102", "20270103", "20270104"]) {
      expect(scheduleHasServiceOn(merged.schedule, ymd), ymd).toBe(true);
      expect(timetableHasServiceOn(merged.timetable, ymd), ymd).toBe(true);
    }
    expect(merged.schedule.calendars["CA_D6-Saturday"].endDate).toBe("20270102");
    expect(merged.schedule.calendars["CA_A7-Sunday"].startDate).toBe("20270103");
  });

  it("shows scheduled times on Jan 2 and Jan 3 after the merge", () => {
    const merged = mergeToday("20261230");
    const jan2 = nextScheduledDepartures(
      merged.timetable,
      "100",
      "SIM1",
      0,
      new Date("2027-01-02T12:00:00.000Z"),
      1,
    );
    const jan3 = nextScheduledDepartures(
      merged.timetable,
      "100",
      "SIM1",
      0,
      new Date("2027-01-03T12:00:00.000Z"),
      1,
    );
    expect(jan2.length).toBe(1);
    expect(jan3.length).toBe(1);
  });

  it("keeps current patterns until the new period starts and adds new stops/routes", () => {
    const merged = mergeToday("20261230");
    expect(merged.schedule.stops["100"].name).toBe("Old Stop");
    expect(merged.schedule.stops["200"].name).toBe("Brand New Stop");
    expect(merged.schedule.routeDirectionPatterns.SIM1[0][0].patternId).toBe("old");
    expect(merged.schedule.routes.SIM99.routeId).toBe("SIM99");
    expect(merged.networkMap.routes.SIM1.directions[0].shapeRef).toBe("old");
    expect(merged.networkMap.routes.SIM99).toBeTruthy();
  });

  it("renames colliding service ids from the previous period", () => {
    const merged = mergeToday("20261230", true);
    expect(merged.schedule.calendars["CA_D6-Weekday-SDon"].startDate).toBe("20270104");
    expect(
      Object.keys(merged.schedule.calendars).some((id) =>
        id.startsWith("CA_D6-Weekday-SDon__until_"),
      ),
    ).toBe(true);
    expect(scheduleHasServiceOn(merged.schedule, "20270101")).toBe(true);
    expect(scheduleHasServiceOn(merged.schedule, "20270104")).toBe(true);
  });

  it("is a no-op when run again with the same new feed", () => {
    const first = mergeToday("20261230");
    const next = newPeriod();
    const second = mergeGtfsPeriods({
      previousSchedule: first.schedule,
      previousTimetable: first.timetable,
      previousNetworkMap: first.networkMap,
      nextSchedule: next.schedule,
      nextTimetable: next.timetable,
      nextNetworkMap: next.networkMap,
      todayYmd: "20261230",
    });
    const strip = (value: { builtAt?: string; b?: string }) => {
      const copy = structuredClone(value) as Record<string, unknown>;
      delete copy.builtAt;
      delete copy.b;
      return copy;
    };
    expect(strip(second.schedule)).toEqual(strip(first.schedule));
    expect(strip(second.timetable)).toEqual(strip(first.timetable));
    expect(second.networkMap.routes).toEqual(first.networkMap.routes);
  });

  it("drops the old period once it has ended", () => {
    const first = mergeToday("20261230");
    const next = newPeriod();
    expect(
      shouldKeepPreviousPeriod(first.schedule, next.schedule, "20270104"),
    ).toBe(false);
    const later = mergeGtfsPeriods({
      previousSchedule: first.schedule,
      previousTimetable: first.timetable,
      previousNetworkMap: first.networkMap,
      nextSchedule: next.schedule,
      nextTimetable: next.timetable,
      nextNetworkMap: next.networkMap,
      todayYmd: "20270104",
    });
    expect(later.keptPrevious).toBe(false);
    expect(later.schedule.calendars["CA_D6-Saturday"]).toBeUndefined();
    expect(scheduleHasServiceOn(later.schedule, "20270104")).toBe(true);
  });

  it("merges the committed SIM schedule with a feed that starts Jan 3", () => {
    const previousSchedule = JSON.parse(
      readFileSync(`${ROOT}/src/data/gtfs-schedule.json`, "utf8"),
    );
    const previousTimetable = JSON.parse(
      readFileSync(`${ROOT}/src/data/gtfs-timetable.json`, "utf8"),
    );
    const next = newPeriod();
    const merged = mergeSchedules(previousSchedule, next.schedule, "20270102");
    expect(scheduleHasServiceOn(previousSchedule, "20270102")).toBe(true);
    expect(scheduleHasServiceOn(next.schedule, "20270102")).toBe(false);
    for (const ymd of ["20270101", "20270102", "20270103", "20270104"]) {
      expect(scheduleHasServiceOn(merged, ymd), ymd).toBe(true);
    }
    const kept = mergeGtfsPeriods({
      previousSchedule,
      previousTimetable,
      previousNetworkMap: { routes: {}, stops: {}, shapes: {} },
      nextSchedule: next.schedule,
      nextTimetable: next.timetable,
      nextNetworkMap: next.networkMap,
      todayYmd: "20261230",
    });
    expect(kept.keptPrevious).toBe(true);
    expect(timetableHasServiceOn(kept.timetable, "20270102")).toBe(true);
    expect(timetableHasServiceOn(kept.timetable, "20270103")).toBe(true);
    for (const [serviceId, cal] of Object.entries(kept.schedule.calendars)) {
      expect(calendarHasOperatingDays(cal), serviceId).toBe(true);
    }
    const holidayOnly = new Set(
      (previousSchedule.calendarDates as Array<{ serviceId: string }>)
        .map((row) => row.serviceId)
        .filter((id) => !previousSchedule.calendars[id]),
    );
    for (const serviceId of holidayOnly) {
      expect(kept.schedule.calendars[serviceId], serviceId).toBeUndefined();
    }
    expect(
      formatRouteOperatingHoursCaption(
        kept.schedule as GtfsScheduleBundle,
        "SIM30",
      ),
    ).not.toMatch(/Scheduled/);
    expect(scheduleHasServiceOn(kept.schedule, "20261231")).toBe(true);

    const nextTimetable = structuredClone(previousTimetable);
    for (const group of nextTimetable.g as Array<[string, string, string, string[], string[]]>) {
      if (group[1]) group[1] = "20270103";
      if (group[2]) group[2] = "20270327";
      group[3] = [];
      group[4] = [];
    }
    const nextSchedule = structuredClone(previousSchedule);
    const renamed: Record<string, string> = {};
    for (const id of Object.keys(nextSchedule.calendars)) {
      renamed[id] = id.replace("D6", "A7").replace("S6", "H7");
    }
    const calendars: Record<string, unknown> = {};
    for (const [id, cal] of Object.entries(nextSchedule.calendars) as Array<
      [string, { startDate: string; endDate: string }]
    >) {
      calendars[renamed[id]!] = { ...cal, startDate: "20270103", endDate: "20270327" };
    }
    nextSchedule.calendars = calendars;
    nextSchedule.calendarDates = [];
    for (const route of Object.values(nextSchedule.routes) as Array<{
      windows: Array<{ serviceId: string }>;
    }>) {
      route.windows = route.windows
        .filter((w) => renamed[w.serviceId])
        .map((w) => ({ ...w, serviceId: renamed[w.serviceId]! }));
    }
    for (const [stopId, rows] of Object.entries(nextSchedule.stopDepartures ?? {}) as Array<
      [string, Array<{ serviceId: string }>]
    >) {
      nextSchedule.stopDepartures[stopId] = rows
        .filter((w) => renamed[w.serviceId])
        .map((w) => ({ ...w, serviceId: renamed[w.serviceId]! }));
    }

    const first = mergeGtfsPeriods({
      previousSchedule,
      previousTimetable,
      previousNetworkMap: { routes: {}, stops: {}, shapes: {} },
      nextSchedule,
      nextTimetable,
      nextNetworkMap: { routes: {}, stops: {}, shapes: {} },
      todayYmd: "20261230",
    });
    const second = mergeGtfsPeriods({
      previousSchedule: first.schedule,
      previousTimetable: first.timetable,
      previousNetworkMap: first.networkMap,
      nextSchedule,
      nextTimetable,
      nextNetworkMap: { routes: {}, stops: {}, shapes: {} },
      todayYmd: "20261230",
    });
    const strip = (value: { builtAt?: string; b?: string }) => {
      const copy = structuredClone(value) as Record<string, unknown>;
      delete copy.builtAt;
      delete copy.b;
      return copy;
    };
    expect(strip(second.schedule)).toEqual(strip(first.schedule));
    expect(strip(second.timetable)).toEqual(strip(first.timetable));
  });
});
