#!/usr/bin/env node
/**
 * Estimates billable Worker /api requests per typical visit (Workers Free: static assets free).
 * "Before" = PR #183 base behavior; "After" = static map/geo + /api/live/board + visibility pause.
 */

const POLL_MS = 30_000;
const ACTIVE_MIN = 5;

function pollsInWindow(ms, visible) {
  if (!visible) return 0;
  const ticks = Math.floor((ms - 1) / POLL_MS);
  return Math.max(0, ticks + 1);
}

function model({ label, initialWorker, pollWorkerPerTick, extraWorker = 0, visibleMs }) {
  const polls = pollsInWindow(visibleMs, true);
  const total = initialWorker + polls * pollWorkerPerTick + extraWorker;
  console.log(`${label}: ${total} Worker /api requests (${polls} live polls × ${pollWorkerPerTick})`);
  return total;
}

console.log("SimBus visit request model (5 min foreground + 20 min background tab)\n");
console.log("Static assets (map, lines, gtfs geo, SPA chunks) are FREE and omitted.\n");

const beforeActive = model({
  label: "Before — 5 min map + arrivals (visible)",
  initialWorker: 4,
  pollWorkerPerTick: 2,
  extraWorker: 1,
  visibleMs: ACTIVE_MIN * 60_000,
});
const beforeBg = model({
  label: "Before — 20 min background (old: still polled when 'visible' only; hidden=0)",
  initialWorker: 0,
  pollWorkerPerTick: 2,
  visibleMs: 0,
});

const afterActive = model({
  label: "After — 5 min map + arrivals (visible)",
  initialWorker: 1,
  pollWorkerPerTick: 1,
  extraWorker: 0,
  visibleMs: ACTIVE_MIN * 60_000,
});
const afterBg = model({
  label: "After — 20 min background (polling paused)",
  initialWorker: 0,
  pollWorkerPerTick: 1,
  visibleMs: 0,
});

const beforeVisit = beforeActive + beforeBg;
const afterVisit = afterActive + afterBg;
const freeDaily = 100_000;

console.log("");
console.log(`Per visit total: before ≈ ${beforeVisit}, after ≈ ${afterVisit}`);
console.log(
  `Workers Free (${freeDaily.toLocaleString()}/day): before ≈ ${Math.floor(freeDaily / beforeVisit).toLocaleString()} visits/day, after ≈ ${Math.floor(freeDaily / afterVisit).toLocaleString()} visits/day`,
);
console.log(
  `(Assumes before: health + map + lines + geo + 2 polls/tick + routes/active once; after: health once + 1 live/board poll/tick; idle backoff not counted.)`,
);

const ferryNearby = model({
  label: "After ferries — 5 min at St. George (SI Ferry once + NYC Ferry every 30s)",
  initialWorker: 1 + 2,
  pollWorkerPerTick: 1,
  extraWorker: pollsInWindow(ACTIVE_MIN * 60_000, true) - 1,
  visibleMs: ACTIVE_MIN * 60_000,
});
const ferryMap = model({
  label: "After ferries — 5 min map with NYC Ferry boats (vehicles every poll tick)",
  initialWorker: 1,
  pollWorkerPerTick: 2,
  visibleMs: ACTIVE_MIN * 60_000,
});
console.log(
  `Ferry visit extras stay off /api/live/board. Nearby SI Ferry is one cached schedule request; NYC Ferry nearby and boat positions refresh while those surfaces are visible. Example totals: St. George nearby ≈ ${ferryNearby}, map with boats ≈ ${ferryMap}.`,
);
