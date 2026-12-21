import { describe, expect, it } from "vitest";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";
import {
  formatOperatingDayLabel,
  formatRouteOperatingHoursCaption,
  formatTimeIntervalsCaption,
} from "../src/gtfs/operating-hours-caption";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { gtfsTimeToMinutes } from "../src/gtfs/time";

const peakBundle: GtfsScheduleBundle = {
  builtAt: "test",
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
      startDate: "20260101",
      endDate: "20261231",
    },
  },
  calendarDates: [],
  routes: {
    PEAK: {
      routeId: "PEAK",
      windows: [
        {
          serviceId: "WEEKDAY",
          directionId: 0,
          firstDeparture: "05:15:00",
          lastDeparture: "09:52:00",
        },
        {
          serviceId: "WEEKDAY",
          directionId: 1,
          firstDeparture: "15:50:00",
          lastDeparture: "20:22:00",
        },
      ],
    },
  },
};

const dailyBundle: GtfsScheduleBundle = {
  builtAt: "test",
  sourceUrl: "test",
  calendars: {
    ALL: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: true,
      sunday: true,
      startDate: "20260101",
      endDate: "20261231",
    },
  },
  calendarDates: [],
  routes: {
    DAILY: {
      routeId: "DAILY",
      windows: [
        {
          serviceId: "ALL",
          directionId: 0,
          firstDeparture: "05:00:00",
          lastDeparture: "23:00:00",
        },
        {
          serviceId: "ALL",
          directionId: 1,
          firstDeparture: "05:30:00",
          lastDeparture: "23:30:00",
        },
      ],
    },
  },
};

const overnightBundle: GtfsScheduleBundle = {
  builtAt: "test",
  sourceUrl: "test",
  calendars: {
    WK: {
      monday: true,
      tuesday: true,
      wednesday: true,
      thursday: true,
      friday: true,
      saturday: false,
      sunday: false,
      startDate: "20260101",
      endDate: "20261231",
    },
  },
  calendarDates: [],
  routes: {
    LATE: {
      routeId: "LATE",
      windows: [
        {
          serviceId: "WK",
          directionId: 0,
          firstDeparture: "10:00:00",
          lastDeparture: "23:40:00",
        },
        {
          serviceId: "WK",
          directionId: 1,
          firstDeparture: "11:00:00",
          lastDeparture: "26:34:00",
        },
      ],
    },
  },
};

describe("formatOperatingDayLabel", () => {
  it("labels common masks", () => {
    expect(
      formatOperatingDayLabel({
        monday: true,
        tuesday: true,
        wednesday: true,
        thursday: true,
        friday: true,
        saturday: false,
        sunday: false,
      }),
    ).toBe("Weekdays");
    expect(
      formatOperatingDayLabel({
        monday: true,
        tuesday: true,
        wednesday: true,
        thursday: true,
        friday: true,
        saturday: true,
        sunday: true,
      }),
    ).toBe("Daily");
  });
});

describe("formatTimeIntervalsCaption", () => {
  it("splits peak-style gaps", () => {
    const caption = formatTimeIntervalsCaption([
      { start: gtfsTimeToMinutes("05:15:00"), end: gtfsTimeToMinutes("09:52:00") },
      { start: gtfsTimeToMinutes("15:50:00"), end: gtfsTimeToMinutes("20:22:00") },
    ]);
    expect(caption).toBe("5:15–9:52 AM & 3:50–8:22 PM");
  });

  it("merges overlapping direction spans", () => {
    const caption = formatTimeIntervalsCaption([
      { start: gtfsTimeToMinutes("10:00:00"), end: gtfsTimeToMinutes("23:40:00") },
      { start: gtfsTimeToMinutes("11:00:00"), end: gtfsTimeToMinutes("26:34:00") },
    ]);
    expect(caption).toBe("10:00 AM–2:34 AM");
  });
});

describe("formatRouteOperatingHoursCaption", () => {
  it("formats weekday peak service", () => {
    expect(formatRouteOperatingHoursCaption(peakBundle, "PEAK")).toBe(
      "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM",
    );
  });

  it("formats daily all-day service", () => {
    expect(formatRouteOperatingHoursCaption(dailyBundle, "DAILY")).toBe(
      "Daily · 5:00 AM–11:30 PM",
    );
  });

  it("formats after-midnight last trips", () => {
    expect(formatRouteOperatingHoursCaption(overnightBundle, "LATE")).toBe(
      "Weekdays · 10:00 AM–2:34 AM",
    );
  });

  it("matches committed SIM30 schedule", () => {
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM30")).toBe(
      "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM",
    );
  });

  it("includes separate weekend hours for SIM3C", () => {
    const caption = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM3C");
    expect(caption).toContain("Weekdays ·");
    expect(caption).toContain("Sat ·");
    expect(caption).toContain("Sun ·");
  });
});