import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ferryRefreshMeaningfulDiff } from "../scripts/ferry-refresh-diff.mjs";
import {
  NYCFERRY_REFRESH_FILES,
  SIFERRY_REFRESH_FILES,
} from "../scripts/gtfs-refresh-lib.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

describe("ferry refresh diff", () => {
  const restores: Array<{ rel: string; raw: string }> = [];

  afterEach(() => {
    for (const { rel, raw } of restores) writeFileSync(join(ROOT, rel), raw);
    restores.length = 0;
  });

  it("treats builtAt-only ferry schedule edits as unchanged", () => {
    const rel = SIFERRY_REFRESH_FILES[0]!;
    const raw = readFileSync(join(ROOT, rel), "utf8");
    restores.push({ rel, raw });
    const value = JSON.parse(raw) as { builtAt: string };
    value.builtAt = "2099-01-01T00:00:00.000Z";
    writeFileSync(join(ROOT, rel), JSON.stringify(value));
    const result = ferryRefreshMeaningfulDiff(SIFERRY_REFRESH_FILES, ROOT);
    expect(result.meaningful).toBe(false);
  });

  it("detects a planner pattern file change", () => {
    const rel = NYCFERRY_REFRESH_FILES[1]!;
    const raw = readFileSync(join(ROOT, rel), "utf8");
    restores.push({ rel, raw });
    const value = JSON.parse(raw) as { firstDate: string };
    value.firstDate = "19990101";
    writeFileSync(join(ROOT, rel), JSON.stringify(value));
    const result = ferryRefreshMeaningfulDiff(NYCFERRY_REFRESH_FILES, ROOT);
    expect(result.meaningful).toBe(true);
    expect(result.changedFiles).toContain(rel);
  });

  it("matches committed ferry files against HEAD", () => {
    execSync("git rev-parse HEAD", { cwd: ROOT });
    expect(ferryRefreshMeaningfulDiff(SIFERRY_REFRESH_FILES, ROOT).meaningful).toBe(false);
    expect(ferryRefreshMeaningfulDiff(NYCFERRY_REFRESH_FILES, ROOT).meaningful).toBe(false);
  });
});
