#!/usr/bin/env node
/**
 * Open, update, or close the GitHub issue that flags a schedule about to run out.
 * Local: node scripts/schedule-end-alert.mjs
 * CI: GH_TOKEN and GITHUB_REPOSITORY must be set; pass --apply to write the issue.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import {
  SCHEDULE_END_ALERT_TITLE,
  agenciesEndingSoon,
  scheduleEndAlertBody,
} from "./schedule-end-alert-lib.mjs";

const ROOT = join(import.meta.dirname, "..");
const apply = process.argv.includes("--apply");

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", env: process.env }).trim();
}

function openAlertIssue() {
  const raw = gh([
    "issue",
    "list",
    "--state",
    "open",
    "--search",
    `${SCHEDULE_END_ALERT_TITLE} in:title`,
    "--json",
    "number,title",
  ]);
  const issues = JSON.parse(raw || "[]");
  return issues.find((issue) => issue.title === SCHEDULE_END_ALERT_TITLE) ?? null;
}

const ending = agenciesEndingSoon({ root: ROOT });
if (!ending.length) {
  console.log("All agency schedules cover more than 7 NY days.");
  if (apply) {
    const existing = openAlertIssue();
    if (existing) {
      gh([
        "issue",
        "close",
        String(existing.number),
        "--comment",
        "Every agency schedule now covers more than 7 days.",
      ]);
      console.log(`Closed issue #${existing.number}.`);
    }
  }
  process.exit(0);
}

const today = ending[0].today;
const body = scheduleEndAlertBody(ending, { today });
for (const agency of ending) {
  console.warn(
    `${agency.name} schedule ends ${agency.endYmd ?? "unknown"} (today ${today}).`,
  );
}

if (!apply) process.exit(0);

const existing = openAlertIssue();
if (existing) {
  gh(["issue", "edit", String(existing.number), "--body", body]);
  console.log(`Updated issue #${existing.number}.`);
} else {
  const url = gh(["issue", "create", "--title", SCHEDULE_END_ALERT_TITLE, "--body", body]);
  console.log(`Opened ${url}`);
}
