#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildGtfsRefreshSummary,
  loadRefreshSnapshots,
  validateGtfsRefresh,
} from "./gtfs-refresh-lib.mjs";

const ROOT = join(import.meta.dirname, "..");
const baselineDir = join(ROOT, ".gtfs-refresh-baseline");

function loadBaseline() {
  const schedule = JSON.parse(
    readFileSync(join(baselineDir, "src__data__gtfs-schedule.json"), "utf8"),
  );
  const networkMap = JSON.parse(
    readFileSync(join(baselineDir, "src__data__gtfs-network-map.json"), "utf8"),
  );
  return { schedule, networkMap };
}

const baseline = loadBaseline();
const current = loadRefreshSnapshots(ROOT);
const validation = validateGtfsRefresh({
  root: ROOT,
  baseline,
});

let body = buildGtfsRefreshSummary({ baseline, current });

const extraIssues = (process.env.GTFS_REFRESH_EXTRA_ISSUES ?? "")
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean);
const allIssues = [...validation.issues, ...extraIssues];
const unsafe = allIssues.length > 0;

if (validation.warnings.length) {
  body =
    `## Coverage / review notes\n\n` +
    validation.warnings.map((w) => `- ${w}`).join("\n") +
    `\n\n---\n\n` +
    body;
}

if (unsafe) {
  body =
    `## ⚠️ Not safe to merge — validation failed\n\n` +
    allIssues.map((i) => `- ${i}`).join("\n") +
    `\n\n---\n\n` +
    body;
}

const outPath = process.argv[2] ?? join(ROOT, ".gtfs-refresh-pr-body.md");
writeFileSync(outPath, body);
console.log(`Wrote ${outPath}`);