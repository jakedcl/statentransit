import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  agenciesEndingSoon,
  scheduleEndAlertBody,
  simScheduleEndYmd,
} from "../scripts/schedule-end-alert-lib.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

function writeTree(dir: string, files: Record<string, unknown>) {
  for (const [rel, value] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, JSON.stringify(value));
  }
}

describe("schedule end-date alert", () => {
  it("reads the committed SIM calendar end", () => {
    expect(simScheduleEndYmd(ROOT)).toMatch(/^\d{8}$/);
  });

  it("flags an agency whose schedule ends within 7 NY days", () => {
    const tmp = join(ROOT, ".tmp-schedule-end-alert");
    rmSync(tmp, { recursive: true, force: true });
    writeTree(tmp, {
      "src/data/gtfs-schedule.json": {
        calendars: { WD: { startDate: "20261201", endDate: "20270102" } },
        calendarDates: [],
      },
      "src/data/agencies/nyc-dot-siferry-schedule.json": { feedEndDate: "20280117" },
      "src/data/agencies/nyc-ferry-schedule.json": { feedEndDate: "20271231" },
    });
    const ending = agenciesEndingSoon({
      root: tmp,
      now: new Date("2026-12-31T17:00:00.000Z"),
    });
    rmSync(tmp, { recursive: true, force: true });
    expect(ending.map((row) => row.id)).toEqual(["mta-nyct-sim"]);
    expect(ending[0]?.endYmd).toBe("20270102");
  });

  it("does not flag a schedule that still covers more than 7 days", () => {
    const tmp = join(ROOT, ".tmp-schedule-end-alert-ok");
    rmSync(tmp, { recursive: true, force: true });
    writeTree(tmp, {
      "src/data/gtfs-schedule.json": {
        calendars: { WD: { startDate: "20261201", endDate: "20270327" } },
        calendarDates: [],
      },
      "src/data/agencies/nyc-dot-siferry-schedule.json": { feedEndDate: "20280117" },
      "src/data/agencies/nyc-ferry-schedule.json": { feedEndDate: "20271231" },
    });
    const ending = agenciesEndingSoon({
      root: tmp,
      now: new Date("2026-12-31T17:00:00.000Z"),
    });
    rmSync(tmp, { recursive: true, force: true });
    expect(ending).toEqual([]);
  });

  it("names each agency in the issue body", () => {
    const body = scheduleEndAlertBody(
      [{ name: "SIM", endYmd: "20270102" }],
      { today: "20261231" },
    );
    expect(body).toContain("SIM");
    expect(body).toContain("2027-01-02");
    expect(body).toContain("2026-12-31");
  });
});
