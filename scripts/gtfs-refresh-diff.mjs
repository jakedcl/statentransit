#!/usr/bin/env node
/**
 * After gtfs-refresh.mjs: decide whether refreshed data differs beyond metadata.
 * Writes GITHUB_OUTPUT `changed=true|false` and handles no-op refresh cleanup in CI.
 */
import { execSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  GTFS_DATA_FILES,
  baselineArtifactPath,
  gtfsRefreshMeaningfulDiff,
} from "./gtfs-refresh-lib.mjs";

const ROOT = join(import.meta.dirname, "..");
const baselineDir = join(ROOT, ".gtfs-refresh-baseline");

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function appendStepSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
}

function restoreCommittedDataFiles() {
  for (const rel of GTFS_DATA_FILES) {
    const from = baselineArtifactPath(baselineDir, rel);
    if (!existsSync(from)) {
      throw new Error(`Missing baseline copy: ${from}`);
    }
    cpSync(from, join(ROOT, rel), { force: true });
  }
  execSync(`git checkout -- ${GTFS_DATA_FILES.map((f) => `"${f}"`).join(" ")}`, {
    cwd: ROOT,
    stdio: "inherit",
  });
}

function closeOpenRefreshPr() {
  if (!process.env.GH_TOKEN && !process.env.GITHUB_TOKEN) return;
  try {
    const num = execSync(
      'gh pr list --head chores/gtfs-data-refresh --state open --json number -q ".[0].number"',
      { cwd: ROOT, encoding: "utf8", env: process.env },
    ).trim();
    if (!num) return;
    execSync(
      `gh pr close ${num} --comment "No GTFS data changes after ignoring refresh timestamps; closing automated PR."`,
      { cwd: ROOT, stdio: "inherit", env: process.env },
    );
  } catch {
    // No open PR or insufficient permissions — non-fatal for local runs.
  }
  try {
    execSync("git push origin --delete chores/gtfs-data-refresh", {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env,
    });
  } catch {
    // Branch may not exist on the remote.
  }
}

function main() {
  if (!existsSync(baselineDir)) {
    console.error("Missing .gtfs-refresh-baseline — run scripts/gtfs-refresh.mjs first.");
    process.exit(1);
  }

  const { meaningful, changedFiles } = gtfsRefreshMeaningfulDiff({
    root: ROOT,
    baselineDir,
  });

  if (!meaningful) {
    console.log("No meaningful GTFS data changes (metadata timestamps ignored).");
    restoreCommittedDataFiles();
    closeOpenRefreshPr();
    setOutput("changed", "false");
    appendStepSummary("## GTFS refresh: no data changes");
    appendStepSummary(
      "Refreshed feeds match committed data (`builtAt`, `fetchedAt`, timetable `b`, and `etag` ignored).",
    );
    return;
  }

  for (const rel of changedFiles) {
    console.log(`Meaningful change: ${rel}`);
  }
  setOutput("changed", "true");
}

main();