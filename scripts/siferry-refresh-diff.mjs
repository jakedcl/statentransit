#!/usr/bin/env node
/**
 * After gtfs:build:ferries, decide whether the committed SI Ferry JSON changed
 * beyond builtAt. Restores the file when the only delta is the timestamp.
 */
import { execSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const REL = "src/data/agencies/nyc-dot-siferry-schedule.json";
const abs = join(ROOT, REL);

function stripBuiltAt(raw) {
  const value = JSON.parse(raw);
  delete value.builtAt;
  return JSON.stringify(value);
}

const before = stripBuiltAt(execSync(`git show HEAD:${REL}`, { cwd: ROOT, encoding: "utf8" }));
const afterRaw = readFileSync(abs, "utf8");
const changed = before !== stripBuiltAt(afterRaw);

if (!changed) {
  writeFileSync(abs, execSync(`git show HEAD:${REL}`, { cwd: ROOT }));
}

const out = process.env.GITHUB_OUTPUT;
if (out) appendFileSync(out, `changed=${changed ? "true" : "false"}\n`);
console.log(changed ? "SI Ferry schedule changed" : "SI Ferry schedule unchanged");
