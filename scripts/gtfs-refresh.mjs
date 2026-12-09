#!/usr/bin/env node
/**
 * Full static-data refresh for CI and local use:
 *   gtfs:build (schedule, timetable, network map, MTA shapes, line artifacts)
 * with strict upstream fetch and post-build validation.
 */
import { execSync } from "node:child_process";
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  GTFS_DATA_FILES,
  loadRefreshSnapshots,
  validateGtfsRefresh,
} from "./gtfs-refresh-lib.mjs";

const ROOT = join(import.meta.dirname, "..");
const baselineDir = join(ROOT, ".gtfs-refresh-baseline");

function main() {
  mkdirSync(baselineDir, { recursive: true });
  const baseline = loadRefreshSnapshots(ROOT);
  for (const rel of GTFS_DATA_FILES) {
    cpSync(join(ROOT, rel), join(baselineDir, rel.replaceAll("/", "__")), {
      force: true,
    });
  }

  const env = {
    ...process.env,
    GTFS_REFRESH_STRICT: "1",
  };
  console.log("Running npm run gtfs:build (strict upstream)…");
  execSync("npm run gtfs:build", { stdio: "inherit", cwd: ROOT, env });

  const result = validateGtfsRefresh({
    root: ROOT,
    baseline: { schedule: baseline.schedule, networkMap: baseline.networkMap },
  });

  for (const w of result.warnings) console.warn(`WARNING: ${w}`);
  if (!result.safe) {
    console.error("GTFS refresh validation failed:");
    for (const issue of result.issues) console.error(`  - ${issue}`);
    process.exit(1);
  }
  console.log(
    `GTFS refresh ok: ${result.stats.routeCount} routes, calendar through ${result.stats.calendarEnd}`,
  );
}

main();