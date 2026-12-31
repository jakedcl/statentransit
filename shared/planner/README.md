# Shared planner engine

Pure TypeScript trip planner used by SimBus and, later, JC Transit. One folder, identical bytes in both repos. No JSON, DOM, `fetch`, `@config`, or agency names. Each app passes in a network, a config, and a live adapter.

SimBus (`jakedcl/statentransit`) owns this folder. JC Transit holds a pinned copy.

## Public API

Import from `shared/planner/index.ts` (apps may alias that as `@planner`).

| Export | Role |
|---|---|
| `PLANNER_VERSION` | Semver of this folder. Also stored in `VERSION`. |
| `buildNet(raw, regionOf)` | Expand a `RawNet` (same shape as JC `transit.json`) into a `Net`. |
| `canBoard` / `canExit` / `nearest` | Pattern boarding rules and nearby stops. |
| `meters` | Straight-line distance. |
| `dayStart` / `dateKey` / `toInput` / `fromInput` | Service-day and datetime-local conversion. Time zone is an argument. |
| `daysBetween` / `runs` / `departures` / `arrivalAt` / `bindDepartures` | Schedule, with live times merged by a `LiveAdapter`. |
| `plan(net, departures, config, from, to, at)` | Up to one transfer. Returns `{ trips, walkOnly, samePlace }`. |
| `liveStops(plan, limit)` | Unique first boarding stops, for a live lookup after the schedule plan. |
| `diagnose(...)` | Why there is no trip, and when service next runs. |

`trip.id` is the route labels joined by `+`. Keep one trip per combination, so the id is stable across replans. Put `trip.id` in share links, not a card index.

## Config

Every limit lives on `PlannerConfig`: time zone, `regionOf`, walk minutes, walk tiers, boarding minutes, transfer distance, `allowTransfer`, `routeLabel`, search window, ranking, walk-only hint, and `samePlaceMeters`.

Walk tiers are tried in order until one yields a **direct** trip. Results from the tiers that ran are ranked together.

## Live adapter

`departures(net, adapter, timeZone, stopId, from, to)` asks the adapter:

- `extra` for live runs with no scheduled trip (PATH countdowns), plus `scheduleFrom` when the timetable takes over.
- `run` for the live state of one scheduled run (ferry or bus predictions).
- `maxLate` for how far back to look for a late vehicle.

The adapter must never return the same vehicle from both `extra` and `run`. Pass `null` to plan from the schedule only. Apps ignore live data older than 90 seconds, or when leaving more than 10 minutes from now.

## Ranking

1. Same place (`samePlaceMeters`) returns no trips.
2. Search, at most one transfer.
3. Best trip per route combination: earliest arrival, then less walking, then later departure.
4. Drop rides no quicker than walking when both ends share a region (door to door).
5. Sort by arrival, then fewer legs, then later departure.
6. Drop a transfer unless it beats the best direct trip by more than `rank.transferGainMinutes`. Keep one transfer per mode pair.
7. Drop trips more than `rank.windowMinutes` after the best **remaining** trip.
8. Keep `rank.maxTrips`, then attach two later departures of the first leg.

The core always refuses walking between regions and a second leg with the same label.

## Code limits

These bytes run in two toolchains, and SimBus still supports Safari 15:

- Relative imports end in `.ts`.
- No enums, namespaces, or parameter properties. Use `import type`.
- No `.at()`, `findLast`, or `toSorted`.
- Production files import nothing outside this folder. Tests may import Vitest and `node:` builtins.

`test/boundaries.test.ts` enforces the import and syntax rules.

## Version and lock

`VERSION` is the human version. The pin is the git tree hash of this folder, which covers every file name, mode, and byte.

JC Transit will store `shared/planner.lock.json` (outside the copied folder):

```json
{
  "repo": "jakedcl/statentransit",
  "path": "shared/planner",
  "commit": "<commit on statentransit main>",
  "tree": "<git tree hash of shared/planner at that commit>",
  "version": "1.0.0"
}
```

`tree` is `git rev-parse <commit>:shared/planner`. GitHub's `git/trees/<commit>:shared/planner` returns the same hash.

To take a new copy:

1. Edit and merge in SimBus.
2. In JC Transit, replace `shared/planner/` with that commit's folder and rewrite the lock.
3. JC Transit CI fails if the copy's tree hash is not `lock.tree`, or if GitHub reports a different hash at `lock.commit`. Being behind SimBus does not fail a PR.

Do not edit the copy in JC Transit. Change the engine here.

## Tests

From the SimBus repo root, `npm test` runs `shared/planner/test/**/*.test.ts` with the rest of the unit suite. Fixtures:

- `test/path-like.ts` — the PATH / ferry / light-rail network from JC's engine tests.
- `test/simbus-like.ts` — a tiny SIM + ferry network.
- `test/jc-live.ts` — JC's PATH handover and ferry matching as a `LiveAdapter`.
- `test/path-parity.test.ts` — recorded results for the PATH-like fixture.

JC-style and SimBus-style configs both run here, so a change that breaks either app's rules fails in this repo.
