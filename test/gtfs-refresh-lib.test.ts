import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  baselineArtifactPath,
  buildGtfsRefreshSummary,
  GTFS_DATA_FILES,
  gtfsRefreshMeaningfulDiff,
  stripGtfsMetadataForCompare,
  stableJsonStringify,
  validateGtfsRefresh,
} from "../scripts/gtfs-refresh-lib.mjs";
import { mergeGtfsPeriods } from "../scripts/gtfs-period-merge.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

describe("validateGtfsRefresh", () => {
  it("passes on the committed data tree", () => {
    const result = validateGtfsRefresh({ root: ROOT });
    expect(result.ok).toBe(true);
    expect(result.stats.routeCount).toBeGreaterThan(20);
  });

  it("warns (does not block) when MTA feed ends inside the preferred horizon", () => {
    const baseline = validateGtfsRefresh({ root: ROOT });
    const end = baseline.stats.calendarEnd as string;
    const nearEnd = new Date(
      `${end.slice(0, 4)}-${end.slice(4, 6)}-${end.slice(6, 8)}T17:00:00.000Z`,
    );
    nearEnd.setUTCDate(nearEnd.getUTCDate() - 10);
    const result = validateGtfsRefresh({
      root: ROOT,
      now: nearEnd,
      thresholds: { minDaysAhead: 30 },
    });
    expect(result.safe).toBe(true);
    expect(result.warnings.some((w) => w.includes("MTA has not published"))).toBe(
      true,
    );
    expect(result.issues.some((i) => i.includes("calendar ends"))).toBe(false);
  });

  it("flags removed routes vs baseline", () => {
    const schedule = validateGtfsRefresh({ root: ROOT }).stats;
    const current = {
      schedule: {
        routes: { SIM1: {} },
        calendars: { X: { startDate: "20260101", endDate: "20271231" } },
        feedStopCount: schedule?.stopCount ?? 1000,
      },
      networkMap: { routes: {}, shapes: {} },
    };
    const baseline = {
      schedule: {
        ...current.schedule,
        routes: { ...current.schedule.routes, SIM_REMOVED: { routeId: "x" } },
      },
      networkMap: current.networkMap,
    };
    const result = validateGtfsRefresh({ root: ROOT, baseline });
    expect(result.safe).toBe(false);
    expect(result.issues.some((i) => i.includes("SIM_REMOVED"))).toBe(true);
  });

  it("fails when the new calendar starts after today", () => {
    const tmp = join(ROOT, ".tmp-gtfs-validate-start");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(join(tmp, "src/data"), { recursive: true });
    for (const relPath of GTFS_DATA_FILES) {
      cpSync(join(ROOT, relPath), join(tmp, relPath));
    }
    const schedule = JSON.parse(
      readFileSync(join(tmp, "src/data/gtfs-schedule.json"), "utf8"),
    );
    for (const cal of Object.values(schedule.calendars) as Array<{
      startDate: string;
      endDate: string;
    }>) {
      cal.startDate = "20270103";
      if (cal.endDate < "20270327") cal.endDate = "20270327";
    }
    schedule.calendarDates = [];
    writeFileSync(join(tmp, "src/data/gtfs-schedule.json"), JSON.stringify(schedule));
    const baseline = {
      schedule: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-schedule.json"), "utf8"),
      ),
      networkMap: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
      ),
    };
    const result = validateGtfsRefresh({
      root: tmp,
      baseline,
      now: new Date("2026-12-30T17:00:00.000Z"),
    });
    rmSync(tmp, { recursive: true, force: true });
    expect(result.safe).toBe(false);
    expect(
      result.issues.some(
        (i) => i.includes("does not start until") || i.includes("service lost"),
      ),
    ).toBe(true);
  });

  it("fails when today or the next 7 days lose service the baseline had", () => {
    const tmp = join(ROOT, ".tmp-gtfs-validate-gap");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(join(tmp, "src/data"), { recursive: true });
    for (const relPath of GTFS_DATA_FILES) {
      cpSync(join(ROOT, relPath), join(tmp, relPath));
    }
    const schedule = JSON.parse(
      readFileSync(join(tmp, "src/data/gtfs-schedule.json"), "utf8"),
    );
    const serviceIds = new Set([
      ...Object.keys(schedule.calendars),
      ...(schedule.calendarDates ?? []).map((row: { serviceId: string }) => row.serviceId),
    ]);
    schedule.calendarDates = [
      ...(schedule.calendarDates ?? []),
      ...[...serviceIds].map((serviceId) => ({
        date: "20261231",
        serviceId,
        exceptionType: 2,
      })),
    ];
    writeFileSync(join(tmp, "src/data/gtfs-schedule.json"), JSON.stringify(schedule));
    const baseline = {
      schedule: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-schedule.json"), "utf8"),
      ),
      networkMap: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
      ),
    };
    const result = validateGtfsRefresh({
      root: tmp,
      baseline,
      now: new Date("2026-12-30T17:00:00.000Z"),
    });
    rmSync(tmp, { recursive: true, force: true });
    expect(result.safe).toBe(false);
    expect(result.issues.some((i) => i.includes("service lost on 2026-12-31"))).toBe(
      true,
    );
  });

  it("passes when a merged schedule keeps current service and extends the end date", () => {
    const previousSchedule = JSON.parse(
      readFileSync(join(ROOT, "src/data/gtfs-schedule.json"), "utf8"),
    );
    const previousTimetable = JSON.parse(
      readFileSync(join(ROOT, "src/data/gtfs-timetable.json"), "utf8"),
    );
    const nextSchedule = structuredClone(previousSchedule);
    nextSchedule.builtAt = "2026-12-30T12:00:00.000Z";
    for (const cal of Object.values(nextSchedule.calendars) as Array<{
      startDate: string;
      endDate: string;
    }>) {
      cal.startDate = "20270103";
      cal.endDate = "20270327";
    }
    nextSchedule.calendarDates = [];
    const merged = mergeGtfsPeriods({
      previousSchedule,
      previousTimetable,
      previousNetworkMap: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
      ),
      nextSchedule,
      nextTimetable: previousTimetable,
      nextNetworkMap: JSON.parse(
        readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
      ),
      todayYmd: "20261230",
    });
    const tmp = join(ROOT, ".tmp-gtfs-validate-merged");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(join(tmp, "src/data"), { recursive: true });
    for (const relPath of GTFS_DATA_FILES) {
      cpSync(join(ROOT, relPath), join(tmp, relPath));
    }
    writeFileSync(
      join(tmp, "src/data/gtfs-schedule.json"),
      JSON.stringify(merged.schedule),
    );
    const result = validateGtfsRefresh({
      root: tmp,
      baseline: {
        schedule: previousSchedule,
        networkMap: JSON.parse(
          readFileSync(join(ROOT, "src/data/gtfs-network-map.json"), "utf8"),
        ),
      },
      now: new Date("2026-12-30T17:00:00.000Z"),
    });
    rmSync(tmp, { recursive: true, force: true });
    expect(result.safe).toBe(true);
    expect(result.stats.calendarEnd >= "20270327").toBe(true);
    expect(result.stats.calendarStart <= "20261230").toBe(true);
  });
});

describe("gtfsRefreshMeaningfulDiff", () => {
  const rel = "src/data/gtfs-schedule.json";

  it("treats timestamp-only edits as no meaningful change", () => {
    const before = {
      builtAt: "2026-12-01T12:00:00.000Z",
      routes: { SIM1: { routeId: "1" } },
    };
    const after = {
      builtAt: "2026-12-09T12:00:00.000Z",
      routes: { SIM1: { routeId: "1" } },
    };
    expect(
      stableJsonStringify(stripGtfsMetadataForCompare(rel, before)),
    ).toBe(stableJsonStringify(stripGtfsMetadataForCompare(rel, after)));
  });

  it("detects real schedule payload changes", () => {
    const before = {
      builtAt: "2026-12-01T12:00:00.000Z",
      routes: { SIM1: { routeId: "1" } },
    };
    const after = {
      builtAt: "2026-12-09T12:00:00.000Z",
      routes: { SIM1: { routeId: "1" }, SIM2: { routeId: "2" } },
    };
    expect(
      stableJsonStringify(stripGtfsMetadataForCompare(rel, before)),
    ).not.toBe(stableJsonStringify(stripGtfsMetadataForCompare(rel, after)));
  });

  it("ignores timetable packed builtAt key b", () => {
    const timetableRel = "src/data/gtfs-timetable.json";
    const before = { v: 1, b: "2026-12-01T12:00:00.000Z", r: ["SIM1"], g: [], t: {} };
    const after = { v: 1, b: "2026-12-09T12:00:00.000Z", r: ["SIM1"], g: [], t: {} };
    expect(
      stableJsonStringify(stripGtfsMetadataForCompare(timetableRel, before)),
    ).toBe(stableJsonStringify(stripGtfsMetadataForCompare(timetableRel, after)));
  });

  it("includes SIM and ferry planner pattern files", () => {
    expect(GTFS_DATA_FILES).toContain("src/data/net/mta-nyct-sim.json");
    expect(GTFS_DATA_FILES).toContain("src/data/net/nyc-dot-siferry.json");
    expect(GTFS_DATA_FILES).toContain("src/data/net/nyc-ferry.json");
  });

  it("passes on committed data vs itself via baseline layout", () => {
    const tmp = join(ROOT, ".tmp-gtfs-diff-test");
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    for (const relPath of GTFS_DATA_FILES) {
      cpSync(join(ROOT, relPath), baselineArtifactPath(tmp, relPath));
    }
    const result = gtfsRefreshMeaningfulDiff({ root: ROOT, baselineDir: tmp });
    rmSync(tmp, { recursive: true, force: true });
    expect(result.meaningful).toBe(false);
    expect(result.changedFiles).toEqual([]);
  });
});

describe("buildGtfsRefreshSummary", () => {
  it("mentions route and calendar sections", () => {
    const baseline = {
      schedule: {
        builtAt: "2026-01-01",
        routes: { SIM1: { routeId: "1" } },
        calendars: {
          WD: {
            startDate: "20260101",
            endDate: "20261231",
          },
        },
        calendarDates: [],
      },
      networkMap: { routes: { SIM1: { directions: [{ directionId: 0, shapeRef: "a" }] } }, shapes: { a: [[0, 0], [1, 1]] } },
    };
    const current = {
      schedule: {
        builtAt: "2026-02-01",
        routes: { SIM1: { routeId: "1" }, SIM2: { routeId: "2" } },
        calendars: {
          WD: {
            startDate: "20260101",
            endDate: "20271231",
          },
        },
        calendarDates: [{ date: "20260704", serviceId: "WD", exceptionType: 2 }],
      },
      networkMap: {
        routes: {
          SIM1: { directions: [{ directionId: 0, shapeRef: "a" }] },
          SIM2: { directions: [{ directionId: 0, shapeRef: "b" }] },
        },
        shapes: {
          a: [[0, 0], [1, 1]],
          b: [[2, 2], [3, 3]],
        },
      },
    };
    const body = buildGtfsRefreshSummary({ baseline, current });
    expect(body).toContain("SIM2");
    expect(body).toContain("Service calendars");
    expect(body).toContain("2026-07-04");
  });
});