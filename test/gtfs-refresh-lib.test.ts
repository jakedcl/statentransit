import { cpSync, mkdirSync, rmSync } from "node:fs";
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

const ROOT = new URL("..", import.meta.url).pathname;

describe("validateGtfsRefresh", () => {
  it("passes on the committed data tree", () => {
    const result = validateGtfsRefresh({ root: ROOT });
    expect(result.ok).toBe(true);
    expect(result.stats.routeCount).toBeGreaterThan(20);
  });

  it("warns (does not block) when MTA feed ends inside the preferred horizon", () => {
    const result = validateGtfsRefresh({
      root: ROOT,
      now: new Date("2026-12-20T17:00:00.000Z"),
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