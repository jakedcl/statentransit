#!/usr/bin/env node
/**
 * After a ferry GTFS rebuild: decide whether the committed schedule or planner
 * file changed beyond builtAt. Restores both files when nothing meaningful changed.
 *
 *   node scripts/ferry-refresh-diff.mjs siferry
 *   node scripts/ferry-refresh-diff.mjs nycferry
 */
import { execSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  NYCFERRY_REFRESH_FILES,
  SIFERRY_REFRESH_FILES,
  stableJsonStringify,
  stripGtfsMetadataForCompare,
} from "./gtfs-refresh-lib.mjs";

const ROOT = join(import.meta.dirname, "..");

const AGENCIES = {
  siferry: { files: SIFERRY_REFRESH_FILES, label: "SI Ferry" },
  nycferry: { files: NYCFERRY_REFRESH_FILES, label: "NYC Ferry" },
};

function normalized(rel, value) {
  return stableJsonStringify(stripGtfsMetadataForCompare(rel, value));
}

export function ferryRefreshMeaningfulDiff(files, root = ROOT) {
  const changedFiles = [];
  for (const rel of files) {
    const before = JSON.parse(execSync(`git show HEAD:${rel}`, { cwd: root, encoding: "utf8" }));
    const after = JSON.parse(readFileSync(join(root, rel), "utf8"));
    if (normalized(rel, before) !== normalized(rel, after)) changedFiles.push(rel);
  }
  return { meaningful: changedFiles.length > 0, changedFiles };
}

function restoreCommitted(files) {
  for (const rel of files) {
    writeFileSync(join(ROOT, rel), execSync(`git show HEAD:${rel}`, { cwd: ROOT }));
  }
}

function main() {
  const agency = process.argv[2];
  const spec = AGENCIES[agency];
  if (!spec) {
    console.error("Usage: node scripts/ferry-refresh-diff.mjs siferry|nycferry");
    process.exit(1);
  }

  const { meaningful, changedFiles } = ferryRefreshMeaningfulDiff(spec.files);
  if (!meaningful) restoreCommitted(spec.files);

  const out = process.env.GITHUB_OUTPUT;
  if (out) appendFileSync(out, `changed=${meaningful ? "true" : "false"}\n`);
  if (meaningful) {
    for (const rel of changedFiles) console.log(`Meaningful change: ${rel}`);
    console.log(`${spec.label} schedule changed`);
  } else {
    console.log(`${spec.label} schedule unchanged`);
  }
}

const isDirect =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) main();
