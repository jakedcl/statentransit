import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const fixtureDir = join(import.meta.dirname, "fixtures/nycferry/gtfs");

describe("NYC Ferry build from fixture", () => {
  it("writes namespaced SG stops and St. George departures", () => {
    const dir = mkdtempSync(join(tmpdir(), "nycferry-build-"));
    const out = join(dir, "schedule.json");
    try {
      execFileSync(
        "node",
        [
          "--experimental-strip-types",
          "scripts/gtfs-fetch-nycferry.mjs",
          "--from-dir",
          fixtureDir,
          "--out",
          out,
        ],
        { cwd: join(import.meta.dirname, "..") },
      );
      const bundle = JSON.parse(readFileSync(out, "utf8"));
      expect(bundle.agencyId).toBe("nyc-ferry");
      expect(bundle.terminals.some((t: { stopId: string }) => t.stopId === "nycf:137")).toBe(
        true,
      );
      expect(bundle.routes.some((r: { routeId: string }) => r.routeId === "SG")).toBe(true);
      expect(bundle.departures["1"]["137"].length).toBeGreaterThan(20);
      expect(bundle.routeShapes.SG).toBeTruthy();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
