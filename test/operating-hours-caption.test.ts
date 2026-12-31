import { describe, expect, it } from "vitest";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";
import {
  formatOperatingDayLabel,
  formatRouteOperatingHoursCaption,
  formatTimeIntervalsCaption,
  isContinuous24HourCoverage,
  routeOperatingHoursSegments,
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

const dualDepotWeekday: GtfsScheduleBundle = {
  builtAt: "test",
  sourceUrl: "test",
  calendars: {
    CH_WK: {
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
    YU_WK: {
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
    SIM1: {
      routeId: "SIM1",
      windows: [
        {
          serviceId: "CH_WK",
          directionId: 0,
          firstDeparture: "07:04:00",
          lastDeparture: "08:32:00",
        },
        {
          serviceId: "CH_WK",
          directionId: 1,
          firstDeparture: "15:10:00",
          lastDeparture: "16:25:00",
        },
        {
          serviceId: "YU_WK",
          directionId: 0,
          firstDeparture: "05:01:00",
          lastDeparture: "09:39:00",
        },
        {
          serviceId: "YU_WK",
          directionId: 1,
          firstDeparture: "14:50:00",
          lastDeparture: "20:30:00",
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

const allDayBundle: GtfsScheduleBundle = {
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
    SIM1C: {
      routeId: "SIM1C",
      windows: [
        {
          serviceId: "ALL",
          directionId: 0,
          firstDeparture: "00:00:00",
          lastDeparture: "26:43:00",
        },
        {
          serviceId: "ALL",
          directionId: 1,
          firstDeparture: "00:05:00",
          lastDeparture: "26:40:00",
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

  it("detects continuous 24h coverage", () => {
    expect(
      isContinuous24HourCoverage([
        { start: 0, end: gtfsTimeToMinutes("26:43:00") },
      ]),
    ).toBe(true);
    expect(formatTimeIntervalsCaption([{ start: 0, end: gtfsTimeToMinutes("26:43:00") }])).toBe(
      "24 hrs",
    );
  });

  it("rejects long overnight gaps even when span crosses midnight", () => {
    expect(
      isContinuous24HourCoverage([
        { start: gtfsTimeToMinutes("04:00:00"), end: gtfsTimeToMinutes("20:46:00") },
        { start: gtfsTimeToMinutes("10:20:00"), end: gtfsTimeToMinutes("25:25:00") },
      ]),
    ).toBe(false);
  });
});

describe("formatRouteOperatingHoursCaption", () => {
  it("formats weekday peak service", () => {
    expect(formatRouteOperatingHoursCaption(peakBundle, "PEAK")).toBe(
      "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM",
    );
  });

  it("merges dual-depot weekday windows into one Weekdays line", () => {
    const caption = formatRouteOperatingHoursCaption(dualDepotWeekday, "SIM1");
    expect(caption).toContain("Weekdays ·");
    expect(caption?.match(/Weekdays/g)?.length).toBe(1);
    expect(caption).toBe("Weekdays · 5:01–9:39 AM & 2:50–8:30 PM");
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

  it("labels all-day service as 24/7", () => {
    expect(formatRouteOperatingHoursCaption(allDayBundle, "SIM1C")).toBe("Daily · 24/7");
  });

  it("matches committed SIM30 schedule", () => {
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM30")).toBe(
      "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM",
    );
  });

  it("does not label exception-only calendars as Scheduled", () => {
    const bundle: GtfsScheduleBundle = {
      ...peakBundle,
      calendars: {
        ...peakBundle.calendars,
        HOLIDAY: {
          monday: false,
          tuesday: false,
          wednesday: false,
          thursday: false,
          friday: false,
          saturday: false,
          sunday: false,
          startDate: "20261012",
          endDate: "20261231",
        },
      },
      routes: {
        PEAK: {
          routeId: "PEAK",
          windows: [
            ...peakBundle.routes.PEAK.windows,
            {
              serviceId: "HOLIDAY",
              directionId: 0,
              firstDeparture: "05:15:00",
              lastDeparture: "09:52:00",
            },
          ],
        },
      },
    };
    expect(formatRouteOperatingHoursCaption(bundle, "PEAK")).toBe(
      "Weekdays · 5:15–9:52 AM & 3:50–8:22 PM",
    );
  });
});

describe("committed GTFS schedule captions", () => {
  const scheduleRoutes = Object.keys(gtfsSchedule.routes).sort();

  it("has a caption for every committed SIM schedule route with windows", () => {
    for (const shortName of scheduleRoutes) {
      if (!gtfsSchedule.routes[shortName]?.windows.length) continue;
      expect(formatRouteOperatingHoursCaption(gtfsSchedule, shortName)).not.toBeNull();
    }
  });

  it("never repeats a day label within one route caption", () => {
    for (const shortName of scheduleRoutes) {
      if (!gtfsSchedule.routes[shortName]?.windows.length) continue;
      const segments = routeOperatingHoursSegments(gtfsSchedule, shortName);
      expect(segments).not.toBeNull();
      const labels = segments!.map((s) => s.dayLabel);
      expect(new Set(labels).size).toBe(labels.length);
      const joined = labels.join(",");
      expect(joined.match(/Weekdays/g)?.length ?? 0).toBeLessThanOrEqual(1);
    }
  });

  it("does not show tiny overnight-only spans for 24h routes", () => {
    for (const shortName of scheduleRoutes) {
      if (!gtfsSchedule.routes[shortName]?.windows.length) continue;
      const caption = formatRouteOperatingHoursCaption(gtfsSchedule, shortName)!;
      if (caption.includes("24/7") || caption.includes("24 hrs")) {
        expect(caption).not.toMatch(/12:00 AM–2:\d{2} AM/);
      }
    }
  });

  it("matches key routes", () => {
    const sim1 = formatRouteOperatingHoursCaption(gtfsSchedule, "SIM1");
    expect(sim1?.match(/Weekdays/g)?.length).toBe(1);
    expect(sim1).toBe("Weekdays · 5:01–9:39 AM & 2:50–8:30 PM");
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM1C")).toBe("Daily · 24/7");
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM4C")).toBe(
      "Weekdays · 4:00 AM–1:25 AM · Sat · 4:30 AM–10:32 PM · Sun · 5:00 AM–10:07 PM",
    );
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM31")).toBe(
      "Weekdays · 5:00–10:16 AM & 3:40–8:39 PM",
    );
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM4C")).toContain("Sat ·");
    expect(formatRouteOperatingHoursCaption(gtfsSchedule, "SIM4C")?.match(/Weekdays/g)?.length).toBe(
      1,
    );
  });
});