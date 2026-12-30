import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../scripts/gtfs-csv.mjs";

const fixtureDir = join(import.meta.dirname, "fixtures/siferry/gtfs");

describe("SI Ferry GTFS CSV", () => {
  it("strips a BOM on the first header", () => {
    const rows = parseCsv("\ufeffroute_id,service_id\nSIF,weekday\n");
    expect(rows).toEqual([{ route_id: "SIF", service_id: "weekday" }]);
  });
});

describe("SI Ferry build from fixture", () => {
  it("writes namespaced terminals, calendars, and both directions", () => {
    const dir = mkdtempSync(join(tmpdir(), "siferry-build-"));
    const out = join(dir, "schedule.json");
    try {
      execFileSync(
        "node",
        [
          "--experimental-strip-types",
          "scripts/gtfs-fetch-siferry.mjs",
          "--from-dir",
          fixtureDir,
          "--out",
          out,
        ],
        { cwd: join(import.meta.dirname, "..") },
      );
      const bundle = JSON.parse(readFileSync(out, "utf8"));
      expect(bundle.agencyId).toBe("nyc-dot-siferry");
      expect(bundle.terminals.map((t: { stopId: string }) => t.stopId).sort()).toEqual([
        "sif:stgeorge",
        "sif:whitehall",
      ]);
      expect(bundle.calendars.weekday.monday).toBe(true);
      expect(bundle.calendars.weekend.saturday).toBe(true);
      expect(bundle.calendarDates.some((d: { date: string }) => d.date === "20261225")).toBe(
        true,
      );
      expect(bundle.departures.weekday.stgeorge.length).toBeGreaterThan(50);
      expect(bundle.departures.weekday.whitehall.length).toBeGreaterThan(50);
      expect(bundle.shapes.stgeorge.length).toBeGreaterThan(2);
      expect(bundle.departures.weekday.stgeorge[0].t).toBe("00:00:00");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
