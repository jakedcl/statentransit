#!/usr/bin/env node
/**
 * Theoretical MTA upstream calls per minute for N concurrent users polling like the SimBus client.
 * Assumes warm Cache API per colo (shared across users) and client intervals from config/.
 */
const MONITORING_POLL_S = 30;
const VEHICLES_CACHE_S = 30;
const STOP_MONITORING_CACHE_S = 25;

const USER_COUNTS = [10, 100, 1000, 5000];

/** Nearby feed: 3 unique stops per user (typical); batch shares cache keys per stop. */
function monitoringUpstreamPerMinute(nUsers, uniqueStopsPerUser = 3) {
  const pollsPerMin = 60 / MONITORING_POLL_S;
  // Worst case: every user polls different stops → n * unique stops cache keys.
  // Best case (same stops): uniqueStopsTotal = uniqueStopsPerUser.
  const uniqueStopsWorst = nUsers * uniqueStopsPerUser;
  const upstreamPerPollWorst = uniqueStopsWorst;
  const upstreamPerPollBest = uniqueStopsPerUser;
  const callsPerMinWorst = upstreamPerPollWorst * pollsPerMin;
  const callsPerMinBest = upstreamPerPollBest * pollsPerMin;
  const callsPerMinSharedColo = Math.ceil(uniqueStopsPerUser / (STOP_MONITORING_CACHE_S / pollsPerMin)) * pollsPerMin;
  return { callsPerMinWorst, callsPerMinBest, callsPerMinSharedColo };
}

function vehiclesUpstreamPerMinute() {
  return 60 / VEHICLES_CACHE_S;
}

console.log("SimBus MTA upstream call model (per Cloudflare colo, cache warm)\n");
console.log(
  `All-vehicles bundle: ~${vehiclesUpstreamPerMinute()} operator call(s)/min (MTA guidance: ≤1 per 30s) ✓`,
);
console.log("");

for (const n of USER_COUNTS) {
  const mon = monitoringUpstreamPerMinute(n);
  console.log(`N=${n} users @ ${MONITORING_POLL_S}s monitoring poll:`);
  console.log(
    `  stop-monitoring upstream: best ${mon.callsPerMinBest}/min (same stops) | colo-shared ~${mon.callsPerMinSharedColo}/min | worst ${mon.callsPerMinWorst}/min (all unique stops)`,
  );
  console.log(
    `  + vehicles: ${vehiclesUpstreamPerMinute()}/min regardless of N (shared 30s bundle cache)`,
  );
  console.log(
    `  mta-live rate limit: 90 cost/min/IP — batch charges once per cache miss per stop in one request`,
  );
  console.log("");
}