#!/usr/bin/env node
/**
 * After gtfs:build:ferries, decide whether the committed SI Ferry schedule or
 * planner file changed beyond builtAt. Restores both when the only delta is metadata.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const script = join(import.meta.dirname, "ferry-refresh-diff.mjs");
const result = spawnSync(process.execPath, [script, "siferry"], { stdio: "inherit" });
process.exit(result.status ?? 1);
