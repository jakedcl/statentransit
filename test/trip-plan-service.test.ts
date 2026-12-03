import { describe, expect, it } from "vitest";
import { findNextTripService, runningTripDirections } from "../src/gtfs/trip-plan-service";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const schedule = {
  calendars: {
    weekday: {
      startDate: "20261201", endDate: "20261231",
      monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1,
      saturday: 0, sunday: 0,
    },
  },
  calendarDates: [],
  routes: {
    SIM3: {
      windows: [
        { serviceId: "weekday", directionId: 0, firstDeparture: "06:00:00", lastDeparture: "08:30:00" },
        { serviceId: "weekday", directionId: 1, firstDeparture: "16:00:00", lastDeparture: "20:00:00" },
      ],
    },
  },
} as unknown as GtfsScheduleBundle;

describe("trip service windows", () => {
  it("keeps a closed route in the direction filter as an empty set", () => {
    expect(runningTripDirections(schedule, new Date("2026-12-01T18:00:00Z")).get("SIM3"))
      .toEqual(new Set());
    expect(runningTripDirections(schedule, new Date("2026-12-01T11:30:00Z")).get("SIM3"))
      .toEqual(new Set([0]));
  });

  it("finds the next window for a direction with viable stops", () => {
    const next = findNextTripService(
      schedule,
      [{ routeShortName: "SIM3", directionId: 1 }],
      new Date("2026-12-01T18:00:00Z"),
    );
    expect(next?.toISOString()).toBe("2026-12-01T21:00:00.000Z");
  });

  it("reports no next service within 24 hours over the weekend", () => {
    expect(findNextTripService(
      schedule,
      [{ routeShortName: "SIM3", directionId: 0 }],
      new Date("2026-12-05T18:00:00Z"),
    )).toBeNull();
  });
});
