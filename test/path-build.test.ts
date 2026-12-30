import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const fixtureDir = join(import.meta.dirname, "fixtures/path/gtfs");

describe("PATH build from fixture", () => {
  it("collapses platforms to stations and writes compact trips", () => {
    const dir = mkdtempSync(join(tmpdir(), "path-build-"));
    const out = join(dir, "schedule.json");
    try {
      execFileSync(
        "node",
        [
          "--experimental-strip-types",
          "scripts/gtfs-fetch-path.mjs",
          "--from-dir",
          fixtureDir,
          "--out",
          out,
        ],
        { cwd: join(import.meta.dirname, "..") },
      );
      const bundle = JSON.parse(readFileSync(out, "utf8"));
      expect(bundle.agencyId).toBe("path");
      expect(bundle.stations).toHaveLength(13);
      expect(bundle.stations.some((s: { stopId: string }) => s.stopId === "path:place_WTC")).toBe(
        true,
      );
      expect(bundle.aliases.WTC).toBe("place_WTC");
      expect(bundle.aliases["781747"]).toBe("place_WTC");
      expect(bundle.patterns.length).toBeGreaterThan(3);
      expect(bundle.patterns.every((p: { headsign: string }) => p.headsign.length > 0)).toBe(
        true,
      );
      const trips = Object.values(bundle.trips).flat() as Array<{ t: number[] }>;
      expect(trips.length).toBeGreaterThan(10);
      expect(trips.every((t) => t.t.every((n) => typeof n === "number"))).toBe(true);
      expect(bundle.lines.RED.length).toBeGreaterThan(2);
      expect(bundle.calendars["26D-AllLines-Weekday-16"].monday).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
