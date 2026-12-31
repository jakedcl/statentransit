/**
 * GTFS refresh safety checks and PR diff summaries. Covered by test/gtfs-refresh-lib.test.ts.
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  addDaysYmd,
  calendarSpan,
  nyYmd,
  scheduleHasServiceOn,
} from "./gtfs-period-merge.mjs";

const DATA_DIR = "src/data";
/** Seasonal express routes that borrow base shapes via gtfs-network-shapes.mjs (#67). */
const BORROWED_CORRIDOR_ROUTES = ["SIM4X", "SIM8X"];

export const GTFS_DATA_FILES = [
  `${DATA_DIR}/gtfs-schedule.json`,
  `${DATA_DIR}/gtfs-timetable.json`,
  `${DATA_DIR}/gtfs-network-map.json`,
  `${DATA_DIR}/gtfs-network-map.worker.json`,
  `${DATA_DIR}/network-map-lines.json`,
  `${DATA_DIR}/network-map-lines.packed.json`,
  `${DATA_DIR}/mta-route-shapes.json`,
  `${DATA_DIR}/net/mta-nyct-sim.json`,
  // `gtfs:build` also rebuilds the ferry schedules and planner files.
  `${DATA_DIR}/agencies/nyc-dot-siferry-schedule.json`,
  `${DATA_DIR}/agencies/nyc-ferry-schedule.json`,
  `${DATA_DIR}/net/nyc-dot-siferry.json`,
  `${DATA_DIR}/net/nyc-ferry.json`,
];

export const SIFERRY_REFRESH_FILES = [
  `${DATA_DIR}/agencies/nyc-dot-siferry-schedule.json`,
  `${DATA_DIR}/net/nyc-dot-siferry.json`,
];

export const NYCFERRY_REFRESH_FILES = [
  `${DATA_DIR}/agencies/nyc-ferry-schedule.json`,
  `${DATA_DIR}/net/nyc-ferry.json`,
];

export function readJsonFile(root, relPath) {
  const text = readFileSync(join(root, relPath), "utf8").trim();
  if (!text) throw new Error(`${relPath} is empty`);
  return JSON.parse(text);
}

/** Volatile fields rewritten on every gtfs:build; ignore for refresh PR gating. */
export const GTFS_COMPARE_STRIP_KEYS = new Set(["builtAt", "fetchedAt", "etag"]);

/**
 * @param {string} relPath path under repo root (e.g. src/data/gtfs-timetable.json)
 * @param {unknown} value
 * @param {number} [depth]
 */
export function stripGtfsMetadataForCompare(relPath, value, depth = 0) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripGtfsMetadataForCompare(relPath, item, depth + 1));
  }
  const stripTimetableBuiltAt =
    relPath.endsWith("gtfs-timetable.json") && depth === 0;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (GTFS_COMPARE_STRIP_KEYS.has(key)) continue;
    if (stripTimetableBuiltAt && key === "b") continue;
    out[key] = stripGtfsMetadataForCompare(relPath, child, depth + 1);
  }
  return out;
}

/** @param {unknown} value */
export function stableJsonStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJsonStringify(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableJsonStringify(value[key])}`)
    .join(",")}}`;
}

export function baselineArtifactPath(baselineDir, relPath) {
  return join(baselineDir, relPath.replaceAll("/", "__"));
}

/**
 * Compare post-refresh data files to the pre-refresh baseline (metadata stripped).
 * @param {{ root: string, baselineDir: string }} input
 * @returns {{ meaningful: boolean, changedFiles: string[] }}
 */
function readJsonAtAbsolute(absPath) {
  const text = readFileSync(absPath, "utf8").trim();
  if (!text) throw new Error(`${absPath} is empty`);
  return JSON.parse(text);
}

export function gtfsRefreshMeaningfulDiff(input) {
  const { root, baselineDir } = input;
  const changedFiles = [];
  for (const rel of GTFS_DATA_FILES) {
    const before = readJsonAtAbsolute(baselineArtifactPath(baselineDir, rel));
    const after = readJsonFile(root, rel);
    const normBefore = stripGtfsMetadataForCompare(rel, before);
    const normAfter = stripGtfsMetadataForCompare(rel, after);
    if (stableJsonStringify(normBefore) !== stableJsonStringify(normAfter)) {
      changedFiles.push(rel);
    }
  }
  return { meaningful: changedFiles.length > 0, changedFiles };
}

function routeShortNames(schedule) {
  return Object.keys(schedule.routes ?? {}).sort();
}

function stopCount(schedule) {
  if (typeof schedule.feedStopCount === "number") return schedule.feedStopCount;
  return Object.keys(schedule.stops ?? {}).length;
}

function shapeFingerprint(networkMap, route, directionId) {
  const dir = networkMap.routes?.[route]?.directions?.find(
    (d) => d.directionId === directionId,
  );
  if (!dir?.shapeRef) return null;
  const coords = networkMap.shapes?.[dir.shapeRef];
  if (!coords?.length) return null;
  return createHash("sha1")
    .update(coords.map((c) => `${c[0]},${c[1]}`).join("|"))
    .digest("hex")
    .slice(0, 12);
}

function formatYmd(ymd) {
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

function calendarSpanSummary(schedule) {
  const span = calendarSpan(schedule);
  return {
    minStart: span.minStart || "99991231",
    maxEnd: span.maxEnd || "00000101",
  };
}

/**
 * @param {object} input
 * @param {string} input.root repo root
 * @param {object} [input.baseline] snapshots before refresh
 * @param {Date} [input.now]
 * @param {{ minDaysAhead?: number, maxRouteDrop?: number, maxStopDropRatio?: number }} [input.thresholds]
 */
export function validateGtfsRefresh(input) {
  const {
    root,
    baseline = null,
    now = new Date(),
    thresholds = {},
  } = input;
  const minDaysAhead = thresholds.minDaysAhead ?? 14;
  const maxRouteDrop = thresholds.maxRouteDrop ?? 0;
  const maxStopDropRatio = thresholds.maxStopDropRatio ?? 0.08;

  const issues = [];
  const warnings = [];

  for (const rel of GTFS_DATA_FILES) {
    const abs = join(root, rel);
    try {
      const st = statSync(abs);
      if (st.size < 32) issues.push(`${rel} is too small (${st.size} bytes)`);
    } catch {
      issues.push(`${rel} is missing`);
    }
  }

  let schedule;
  let networkMap;
  try {
    schedule = readJsonFile(root, `${DATA_DIR}/gtfs-schedule.json`);
    networkMap = readJsonFile(root, `${DATA_DIR}/gtfs-network-map.json`);
    readJsonFile(root, `${DATA_DIR}/gtfs-timetable.json`);
  } catch (err) {
    issues.push(err instanceof Error ? err.message : String(err));
    return { ok: false, safe: false, issues, warnings };
  }

  const routes = routeShortNames(schedule);
  const stops = stopCount(schedule);
  if (routes.length < 20) {
    issues.push(`route count suspiciously low (${routes.length})`);
  }
  if (stops < 500) {
    issues.push(`stop count suspiciously low (${stops})`);
  }

  const { minStart, maxEnd } = calendarSpanSummary(schedule);
  const todayYmd = nyYmd(now);
  const needThrough = addDaysYmd(todayYmd, minDaysAhead);
  if (minStart && todayYmd < minStart) {
    issues.push(
      `calendar does not start until ${formatYmd(minStart)} (today ${formatYmd(todayYmd)}) — merge would leave a gap before the new feed`,
    );
  }
  if (todayYmd > maxEnd) {
    issues.push(
      `calendar already expired (today ${formatYmd(todayYmd)}, end ${formatYmd(maxEnd)}) — merge would leave the app on stale schedules`,
    );
  } else if (maxEnd < needThrough) {
    const daysAhead = Math.max(
      0,
      Math.round(
        (Date.UTC(
          Number(maxEnd.slice(0, 4)),
          Number(maxEnd.slice(4, 6)) - 1,
          Number(maxEnd.slice(6, 8)),
        ) -
          Date.UTC(
            Number(todayYmd.slice(0, 4)),
            Number(todayYmd.slice(4, 6)) - 1,
            Number(todayYmd.slice(6, 8)),
          )) /
          86400000,
      ),
    );
    warnings.push(
      `MTA static feed coverage: \`calendar.txt\` ends ${formatYmd(maxEnd)} (${daysAhead} NY days ahead; prefer ${minDaysAhead}). ` +
        `MTA has not published the next service period in gtfs_si.zip yet — this is expected near a period boundary and is not a broken build. ` +
        `Merge if this matches the latest zip; the app will show a stale-schedule notice as the end date approaches.`,
    );
  }

  if (baseline?.schedule) {
    const beforeRoutes = routeShortNames(baseline.schedule);
    const removed = beforeRoutes.filter((r) => !routes.includes(r));
    if (removed.length > maxRouteDrop) {
      issues.push(`routes removed: ${removed.join(", ")}`);
    }
    const beforeStops = stopCount(baseline.schedule);
    if (beforeStops > 0 && stops < beforeStops * (1 - maxStopDropRatio)) {
      issues.push(
        `stop count dropped ${beforeStops} → ${stops} (>${Math.round(maxStopDropRatio * 100)}% loss)`,
      );
    }
    for (let i = 0; i <= 7; i++) {
      const ymd = addDaysYmd(todayYmd, i);
      if (
        scheduleHasServiceOn(baseline.schedule, ymd) &&
        !scheduleHasServiceOn(schedule, ymd)
      ) {
        issues.push(
          `service lost on ${formatYmd(ymd)} (today or the next 7 days must keep prior coverage)`,
        );
      }
    }
  }

  for (const route of routes) {
    const dirs = networkMap.routes?.[route]?.directions ?? [];
    for (const dir of dirs) {
      const fp = shapeFingerprint(networkMap, route, dir.directionId);
      if (!fp) {
        issues.push(`missing shape for ${route} dir ${dir.directionId}`);
      }
    }
  }

  for (const route of BORROWED_CORRIDOR_ROUTES) {
    const dirs = networkMap.routes?.[route]?.directions ?? [];
    if (dirs.length < 2) {
      issues.push(
        `missing GTFS-fallback corridor route ${route} (expected borrowExpressXRouteShapes in gtfs:build)`,
      );
      continue;
    }
    for (const dir of dirs) {
      if (!shapeFingerprint(networkMap, route, dir.directionId)) {
        issues.push(`missing shape for borrowed corridor ${route} dir ${dir.directionId}`);
      }
    }
  }

  try {
    const lines = readJsonFile(root, `${DATA_DIR}/network-map-lines.json`);
    const lineRoutes = new Set(
      (lines.lines?.features ?? []).map((f) => f.properties?.route).filter(Boolean),
    );
    for (const route of BORROWED_CORRIDOR_ROUTES) {
      if (!lineRoutes.has(route)) {
        issues.push(`network-map-lines missing borrowed route ${route}`);
      }
    }
  } catch (err) {
    issues.push(err instanceof Error ? err.message : String(err));
  }

  if (baseline?.networkMap) {
    const shapeChanges = [];
    for (const route of routes) {
      for (const dir of networkMap.routes?.[route]?.directions ?? []) {
        const a = shapeFingerprint(baseline.networkMap, route, dir.directionId);
        const b = shapeFingerprint(networkMap, route, dir.directionId);
        if (a && b && a !== b) {
          shapeChanges.push(`${route}:${dir.directionId}`);
        }
      }
    }
    if (shapeChanges.length > 12) {
      warnings.push(
        `large shape churn (${shapeChanges.length} route-directions); spot-check the map`,
      );
    }
  }

  const safe = issues.length === 0;
  return {
    ok: true,
    safe,
    issues,
    warnings,
    stats: {
      routeCount: routes.length,
      stopCount: stops,
      calendarStart: minStart,
      calendarEnd: maxEnd,
      builtAt: schedule.builtAt,
    },
  };
}

function calendarDatesDiff(before, after) {
  const key = (row) => `${row.date}:${row.serviceId}:${row.exceptionType}`;
  const b = new Map((before ?? []).map((r) => [key(r), r]));
  const a = new Map((after ?? []).map((r) => [key(r), r]));
  const added = [];
  const removed = [];
  for (const [k, row] of a) {
    if (!b.has(k)) added.push(row);
  }
  for (const [k, row] of b) {
    if (!a.has(k)) removed.push(row);
  }
  return { added, removed };
}

function serviceRangeById(calendars) {
  const out = {};
  for (const [id, cal] of Object.entries(calendars ?? {})) {
    out[id] = { start: cal.startDate, end: cal.endDate };
  }
  return out;
}

/**
 * Plain-English refresh summary for the automated PR body.
 */
export function buildGtfsRefreshSummary({ baseline, current }) {
  const beforeRoutes = routeShortNames(baseline.schedule);
  const afterRoutes = routeShortNames(current.schedule);
  const addedRoutes = afterRoutes.filter((r) => !beforeRoutes.includes(r));
  const removedRoutes = beforeRoutes.filter((r) => !afterRoutes.includes(r));

  const calBefore = serviceRangeById(baseline.schedule.calendars);
  const calAfter = serviceRangeById(current.schedule.calendars);
  const calChanges = [];
  for (const id of [...new Set([...Object.keys(calBefore), ...Object.keys(calAfter)])].sort()) {
    const a = calBefore[id];
    const b = calAfter[id];
    if (!a && b) calChanges.push(`- **${id}** added (${formatYmd(b.start)} → ${formatYmd(b.end)})`);
    else if (a && !b) calChanges.push(`- **${id}** removed (was ${formatYmd(a.start)} → ${formatYmd(a.end)})`);
    else if (a && b && (a.start !== b.start || a.end !== b.end)) {
      calChanges.push(
        `- **${id}** ${formatYmd(a.start)}–${formatYmd(a.end)} → ${formatYmd(b.start)}–${formatYmd(b.end)}`,
      );
    }
  }

  const exDiff = calendarDatesDiff(
    baseline.schedule.calendarDates,
    current.schedule.calendarDates,
  );
  const exLines = [];
  for (const row of exDiff.added.slice(0, 40)) {
    const kind = row.exceptionType === 1 ? "added service" : "no service";
    exLines.push(`- ${formatYmd(row.date)} **${row.serviceId}** (${kind})`);
  }
  for (const row of exDiff.removed.slice(0, 20)) {
    exLines.push(`- ~~${formatYmd(row.date)} ${row.serviceId}~~ removed from feed`);
  }
  if (exDiff.added.length > 40) {
    exLines.push(`- …and ${exDiff.added.length - 40} more calendar_dates rows`);
  }

  const shapeChanged = [];
  for (const route of afterRoutes) {
    for (const dir of current.networkMap.routes?.[route]?.directions ?? []) {
      const a = shapeFingerprint(baseline.networkMap, route, dir.directionId);
      const b = shapeFingerprint(current.networkMap, route, dir.directionId);
      if (a && b && a !== b) shapeChanged.push(`${route} dir ${dir.directionId}`);
    }
  }

  const spanBefore = calendarSpanSummary(baseline.schedule);
  const spanAfter = calendarSpanSummary(current.schedule);

  const lines = [
    "Automated refresh of committed GTFS + map geometry (MTA `gtfs_si.zip` and Current Bus Routes dataset).",
    "",
    `**Built:** ${current.schedule.builtAt}`,
    `**Calendar span:** ${formatYmd(spanAfter.minStart)} → ${formatYmd(spanAfter.maxEnd)} (was ${formatYmd(spanBefore.minStart)} → ${formatYmd(spanBefore.maxEnd)})`,
    "",
    "### Routes",
    addedRoutes.length
      ? `- Added: ${addedRoutes.join(", ")}`
      : "- Added: _(none)_",
    removedRoutes.length
      ? `- Removed: ${removedRoutes.join(", ")}`
      : "- Removed: _(none)_",
    "",
    "### Service calendars",
    calChanges.length ? calChanges.join("\n") : "- _(no service_id range changes)_",
    "",
    "### Holidays / exceptions (`calendar_dates`)",
    exLines.length ? exLines.join("\n") : "- _(unchanged)_",
    "",
    "### Route shape geometry",
    shapeChanged.length
      ? shapeChanged.map((s) => `- ${s}`).join("\n")
      : "- _(no fitted shape fingerprint changes)_",
    "",
    "When upstream refresh and in-workflow `verify` (lint, typecheck, unit tests, GTFS smoke, build) pass, this job squash-merges the PR to `main` (Workers Builds deploy). Failures leave the PR open for manual review.",
    "",
    "### Automation notes",
    "- **Repo setting:** GitHub Actions must be allowed to **create pull requests** (Settings → Actions → General → Workflow permissions). Without this, the refresh job cannot open `chores/gtfs-data-refresh`.",
    "- **Verification:** The refresh workflow runs the same core checks as `ci.yml` (no e2e) on `chores/gtfs-data-refresh` before merging; nothing lands on `main` unless those pass.",
    "",
    "_Overpass street-adherence (`npm run gtfs:check-streets`) is intentionally excluded from this workflow; run it locally when changing geometry logic — it is flaky on CI._",
  ];

  return lines.join("\n");
}

export function loadRefreshSnapshots(root) {
  return {
    schedule: readJsonFile(root, `${DATA_DIR}/gtfs-schedule.json`),
    networkMap: readJsonFile(root, `${DATA_DIR}/gtfs-network-map.json`),
  };
}