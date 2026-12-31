import { describe, expect, it } from "vitest";
import { isInRouteScope } from "../config/scope";
import {
  forEachEntryDeparture,
  nextScheduledDepartures,
  type Timetable,
} from "../src/gtfs/timetable";
import { gtfsTimetable } from "../src/gtfs/timetable-data";

/** [rd, group, first, ...deltas] from absolute minute offsets. */
function entry(rd: number, group: number, minutes: number[]): number[] {
  return [rd, group, ...minutes.map((m, i) => (i === 0 ? m : m - minutes[i - 1]))];
}

const hm = (h: number, m: number) => h * 60 + m;

const WEEKDAY = 0;
const WEEKEND = 1;

const timetable: Timetable = {
  v: 1,
  b: "2026-12-01T00:00:00.000Z",
  r: ["SIM1", "SIM2"],
  g: [
    // Mon-Fri; Christmas Day removed
    ["1111100", "20261201", "20271231", [], ["20261225"]],
    // Sat-Sun; Christmas Day added (holiday runs Sunday service)
    ["0000011", "20261201", "20271231", ["20261225"], []],
  ],
  t: {
    // SIM1 direction 0 -> rd 0; SIM2 direction 1 -> rd 3
    "100": [
      entry(0, WEEKDAY, [hm(7, 0), hm(7, 30), hm(8, 0), hm(24, 30)]),
      entry(0, WEEKEND, [hm(9, 0), hm(10, 0)]),
      entry(3, WEEKDAY, [hm(6, 0)]),
    ],
  },
};

const next = (iso: string, count = 3, route = "SIM1", dir = 0) =>
  nextScheduledDepartures(timetable, "100", route, dir, new Date(iso), count);

describe("nextScheduledDepartures", () => {
  it("uses weekday service on a weekday (EST: UTC-5)", () => {
    // Wed 2026-12-09 06:55 EST
    expect(next("2026-12-09T11:55:00Z")).toEqual([
      "2026-12-09T12:00:00.000Z",
      "2026-12-09T12:30:00.000Z",
      "2026-12-09T13:00:00.000Z",
    ]);
  });

  it("uses weekend service on Saturday and Sunday", () => {
    // Sat 2026-12-12 08:00 EST
    expect(next("2026-12-12T13:00:00Z")).toEqual([
      "2026-12-12T14:00:00.000Z",
      "2026-12-12T15:00:00.000Z",
      // Sunday 9:00 EST
      "2026-12-13T14:00:00.000Z",
    ]);
  });

  it("includes a departure at exactly now and skips ones already gone", () => {
    expect(next("2026-12-09T12:30:00Z", 1)).toEqual(["2026-12-09T12:30:00.000Z"]);
    expect(next("2026-12-09T12:30:01Z", 1)).toEqual(["2026-12-09T13:00:00.000Z"]);
  });

  it("keeps a morning trip that is earlier than the previous day's after-midnight trips", () => {
    const overnight: Timetable = {
      ...timetable,
      t: {
        "100": [entry(0, WEEKDAY, [hm(0, 20), hm(7, 0), hm(24, 40), hm(25, 10)])],
      },
    };
    // Thu 2026-12-10 00:10 EST: Wednesday's 24:40/25:10 and Thursday's 00:20 are all still ahead.
    expect(
      nextScheduledDepartures(overnight, "100", "SIM1", 0, new Date("2026-12-10T05:10:00Z"), 2),
    ).toEqual(["2026-12-10T05:20:00.000Z", "2026-12-10T05:40:00.000Z"]);
  });

  it("keeps an earlier trip from a later timetable row", () => {
    const split: Timetable = {
      ...timetable,
      t: {
        "100": [
          entry(0, WEEKDAY, [hm(8, 0), hm(9, 0), hm(10, 0)]),
          entry(0, WEEKDAY, [hm(7, 30), hm(8, 30)]),
        ],
      },
    };
    expect(
      nextScheduledDepartures(split, "100", "SIM1", 0, new Date("2026-12-09T12:00:00Z"), 3),
    ).toEqual([
      "2026-12-09T12:30:00.000Z",
      "2026-12-09T13:00:00.000Z",
      "2026-12-09T13:30:00.000Z",
    ]);
  });

  it("rolls to the next service day after the last departure", () => {
    // Wed 2026-12-09 23:00 EST; SIM2 direction 1 has a single 6:00 weekday trip.
    expect(next("2026-12-10T04:00:00Z", 2, "SIM2", 1)).toEqual([
      "2026-12-10T11:00:00.000Z",
      "2026-12-11T11:00:00.000Z",
    ]);
  });

  it("honors calendar_dates removals and additions", () => {
    // Thu 2026-12-24 22:00 EST: nothing else on the 24th (24:30 trip is 12-25 00:30).
    // Fri 12-25 is a holiday: weekday service removed, weekend service added.
    const result = next("2026-12-25T05:30:00Z", 4);
    // 12-25 00:30 EST (Thursday's 24:30 trip) is 05:30Z, then Friday holiday = weekend times.
    expect(result).toEqual([
      "2026-12-25T05:30:00.000Z",
      "2026-12-25T14:00:00.000Z",
      "2026-12-25T15:00:00.000Z",
      // Sat 12-26 weekend service
      "2026-12-26T14:00:00.000Z",
    ]);
    expect(result).not.toContain("2026-12-25T12:00:00.000Z");
  });

  it("handles after-midnight GTFS times from the previous service day", () => {
    // Fri 2026-12-11 23:50 EST -> 24:30 service-day time is Sat 00:30 EST.
    expect(next("2026-12-12T04:50:00Z", 3)).toEqual([
      "2026-12-12T05:30:00.000Z",
      // Saturday's own service starts 9:00 EST
      "2026-12-12T14:00:00.000Z",
      "2026-12-12T15:00:00.000Z",
    ]);
    // Sat 00:10 EST is already a new calendar day but still Friday's service day.
    expect(next("2026-12-12T05:10:00Z", 1)).toEqual(["2026-12-12T05:30:00.000Z"]);
  });

  it("does not list yesterday's after-midnight trip once it has passed", () => {
    // Sat 00:40 EST: Friday's 24:30 trip left at 00:30.
    expect(next("2026-12-12T05:40:00Z", 1)).toEqual(["2026-12-12T14:00:00.000Z"]);
  });

  it("anchors service days across the DST change (EDT: UTC-4)", () => {
    // Sun 2027-03-14 springs forward at 2am. Monday 03-15 07:00 EDT = 11:00Z.
    expect(next("2027-03-15T10:00:00Z", 1)).toEqual(["2027-03-15T11:00:00.000Z"]);
    // Friday 03-12's 24:30 trip is Sat 03-13 00:30 EST = 05:30Z (day before the change).
    expect(next("2027-03-13T05:00:00Z", 1)).toEqual(["2027-03-13T05:30:00.000Z"]);
    // Sat 03-13 23:00 EST: Sunday 9:00 is already EDT = 13:00Z.
    expect(next("2027-03-14T04:00:00Z", 1)).toEqual(["2027-03-14T13:00:00.000Z"]);
  });

  it("is direction and route specific", () => {
    expect(next("2026-12-09T05:00:00Z", 1, "SIM2", 1)).toEqual(["2026-12-09T11:00:00.000Z"]);
    expect(next("2026-12-09T05:00:00Z", 1, "sim2", 1)).toEqual(["2026-12-09T11:00:00.000Z"]);
    expect(next("2026-12-09T05:00:00Z", 3, "SIM2", 0)).toEqual([]);
  });

  it("returns [] for unknown stops, routes, or a zero count", () => {
    expect(nextScheduledDepartures(timetable, "999", "SIM1", 0, new Date(), 3)).toEqual([]);
    expect(next("2026-12-09T11:55:00Z", 3, "SIM99")).toEqual([]);
    expect(next("2026-12-09T11:55:00Z", 0)).toEqual([]);
  });

  it("returns [] outside the calendar range", () => {
    expect(next("2030-01-01T12:00:00Z")).toEqual([]);
  });
});

describe("committed gtfs-timetable.json", () => {
  it("covers only SIM-scope routes and well-formed entries", () => {
    expect(gtfsTimetable.v).toBe(1);
    expect(gtfsTimetable.r.length).toBeGreaterThan(0);
    expect(gtfsTimetable.r.every((route) => isInRouteScope(route))).toBe(true);
    for (const entries of Object.values(gtfsTimetable.t)) {
      for (const entry of entries) {
        const rd = entry[0]!;
        const group = entry[1]!;
        expect(gtfsTimetable.r[Math.floor(rd / 2)]).toBeDefined();
        expect(gtfsTimetable.g[group]).toBeDefined();
        let index = 0;
        forEachEntryDeparture(gtfsTimetable, entry, (delta) => {
          if (index === 0) expect(delta).toBeGreaterThanOrEqual(0);
          else expect(delta).toBeGreaterThan(0);
          index += 1;
        });
      }
    }
  });

  it("yields upcoming departures for some stop within the feed calendar", () => {
    const [stopId, entries] = Object.entries(gtfsTimetable.t)[0];
    const [rd, group] = entries[0];
    const [, start] = gtfsTimetable.g[group];
    const from = new Date(
      Date.UTC(Number(start.slice(0, 4)), Number(start.slice(4, 6)) - 1, Number(start.slice(6, 8)), 5),
    );
    const out = nextScheduledDepartures(
      gtfsTimetable,
      stopId,
      gtfsTimetable.r[Math.floor(rd / 2)],
      rd % 2,
      from,
      3,
    );
    expect(out.length).toBeGreaterThan(0);
    expect(out).toEqual([...out].sort());
  });
});
