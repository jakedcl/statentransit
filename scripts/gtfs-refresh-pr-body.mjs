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
if (!validation.safe) {
  body =
    `## ⚠️ Not safe to merge — validation failed\n\n` +
    validation.issues.map((i) => `- ${i}`).join("\n") +
    `\n\n---\n\n` +
    body;
}

const outPath = process.argv[2] ?? join(ROOT, ".gtfs-refresh-pr-body.md");
writeFileSync(outPath, body);
console.log(`Wrote ${outPath}`);