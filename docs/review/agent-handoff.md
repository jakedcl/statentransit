# Staten Transit agent handoff

**Start here.** Read this file, [the original execution plan](./execution-plan.md), and [the repo instructions](../../AGENTS.md). Use the original plan for task details and acceptance checks. Use this handoff and the current refs for status and decisions.

- **Repository** `jakedcl/statentransit` (private). UI is Preact and Vite. API is Hono on Cloudflare Workers. Keep the SIM express scope in config and the MTA key in Worker secrets.
- **Stable review URL** [Staten Transit preview](https://lurk-staten-transit-review-statentransit.statentransit.workers.dev/). Keep using this exact URL as work progresses. Update `lurk/staten-transit-review` after verification and check that Cloudflare deployed the intended head.
- **Combined code baseline** `a294eee536bbbe47e4bc42d365aa6afaeafdaf36` contains the work from PRs #32–#47, including drafts, plus integration fixes. [CI on that exact code commit](https://github.com/jakedcl/statentransit/actions/runs/47142658382) passed lint, typecheck, unit tests, build, and all 44 Playwright tests. Arrivals, Plan, and Map were exercised on the review preview.
- **#48 reconciled on the review branch.** `main` (`38360df`) is merged in. Decisions: the shared `query-params.ts` parsers win, so bad coordinates return `invalid_coords` and an empty `at=` means "now" (#46 rejected it; revisit only if Jake wants the stricter rule). The geocode query cap is **120** on both `/api/geocode` and `/api/geocode/stops`, matching `main`, instead of #46's 100. Single-stop and batch monitoring share `stopMonitoringCacheKey`. The batch route charges the `mta-live` quota once per unique stop (new `cost` option on `rateLimitByIp`) and returns `Retry-After` when limited. Per-stop failures still return `null`. Standalone #45, #46 and #42 need the same rebase on `main` before leaving draft.
- **Production baseline** At handoff, `main` was `38360df4592fdaf8f9c4540979d42a884439436c` after PR #48. PR #31 already landed. PRs #32–#47 were still open.

## Resume safely

1. Fetch `main` and `lurk/staten-transit-review`. For the combined app, check out the review branch. For a scoped production PR, start from current `main` and account for any earlier unmerged dependency explicitly.
2. Reconcile [PR #48](https://github.com/jakedcl/statentransit/pull/48) before promoting or updating the review build with API changes. The review branch predates that change. Use the current shared coordinate and `at` parsers in `src/security/query-params.ts`, normalized stop cache keys in `src/mta/api-cache-keys.ts`, and Worker rate-limit and caching behavior already on `main`. Check overlaps with #42, #45, and #46. In particular, keep the batch and single-stop paths on the same canonical cache key, account for the quota impact of each upstream stop fetch, and verify mixed success/failure, Retry-After, and date validation. Current `main` uses a 120-character geocode cap, while #46 used 100 per the original plan. Resolve the difference deliberately and record it.
3. Carry forward the integration behavior already on the review branch. The Plan page combines the latest-request guard, combobox keyboard behavior, result states and desktop layout. It keeps the API ranking when displaying the first three options. Result buttons use the visible card text as their accessible names. Arrivals tests use the batched endpoint. The map page combines focusable stop markers, Escape dismissal, and the map-stop and route sheets. Recheck these combined paths when resolving conflicts.
4. Keep feature PRs small and unmerged until Jake explicitly authorizes a squash merge. Do not force-push the shared review branch or deploy manually to production as part of the handoff. For UI work, link verified 390×844 and 1280×800 previews. Clearly identify screenshots or checks that use recorded or mocked data.
5. Verify using the project scripts. Run `npm ci` first and install Playwright Chromium if needed. Local `npm run dev` uses recorded fixtures without an MTA key.

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## Current work

| PR | Plan item | Change | GitHub status at handoff |
| --- | --- | --- | --- |
| [#32](https://github.com/jakedcl/statentransit/pull/32) | P1-01–03 | Focus, stale suggestions, and latest-request handling | Open for review |
| [#33](https://github.com/jakedcl/statentransit/pull/33) | P1-04–05 | Short labels and suggestion deduplication | Open for review |
| [#34](https://github.com/jakedcl/statentransit/pull/34) | P1-06, P1-08 | Result cards, wait display, and planner states | Open for review |
| [#35](https://github.com/jakedcl/statentransit/pull/35) | P1-07 | Desktop planner panel and full-height map | Open for review |
| [#36](https://github.com/jakedcl/statentransit/pull/36) | P1-09 | Accessible From and To comboboxes | Open for review |
| [#37](https://github.com/jakedcl/statentransit/pull/37) | P2-01 | Walking caps and trip ranking | Open for review |
| [#38](https://github.com/jakedcl/statentransit/pull/38) | P4-05 | Mobile and desktop Figma headers | Open for review |
| [#39](https://github.com/jakedcl/statentransit/pull/39) | P3-04, P4-01 | Merged-stop deduplication and minute formatting | Open for review |
| [#40](https://github.com/jakedcl/statentransit/pull/40) | P4-02 | Arrivals empty and error states | Open for review |
| [#41](https://github.com/jakedcl/statentransit/pull/41) | P3-05 | Parallel map vehicle loading and feed status | Draft |
| [#42](https://github.com/jakedcl/statentransit/pull/42) | P2-02 | Server-side service-window reasons and invalid-date handling | Draft |
| [#43](https://github.com/jakedcl/statentransit/pull/43) | P3-01 | Map start view and rider location | Open for review |
| [#44](https://github.com/jakedcl/statentransit/pull/44) | P3-03 | Accessible Willowbrook stop markers and keyboard dismissal | Draft |
| [#45](https://github.com/jakedcl/statentransit/pull/45) | P4-04 | Batched stop monitoring and per-stop failures | Draft |
| [#46](https://github.com/jakedcl/statentransit/pull/46) | P2-05 | Planner and geocode request validation | Draft |
| [#47](https://github.com/jakedcl/statentransit/pull/47) | P4-07 | Saved location and first-paint skeletons | Draft |

Phase 1 is covered across #32–#36. PR #36 is its combobox accessibility task. The review branch is where all of the implementations can be tested together.

## Open issues and next work

- **#41, live bus performance (opt-in fix, default unchanged).** Measured with the live key: the agency-wide `OperatorRef` call takes about 10.5 s and 2.7 MB, while all 27 SIM lines in parallel take about 0.74 s. The parallel version broke production, though: the Worker hit Cloudflare's subrequest limit ("Too many subrequests by single Worker invocation") and 6 of 27 lines failed. The default is therefore operator-first again. Set `MTA_VEHICLE_FETCH_MODE=lines` only on a Workers plan with a higher subrequest limit (Paid allows 1000).
- **#42, no-direct-trip reasons.** The off-hours Flatiron–Westerleigh check returned `not_running` with a future service time, and viable options returned later. The original St George ferry → Flatiron, Flatiron → Martling Av / Brookspond Pl, and Tottenville → Wall St audit trips still had no eligible direct pairing with the current schedule and walk limits. A nearby destination stop alone is insufficient. Treat those journeys as unresolved audit checks and keep the reason server-side unless Jake approves a new UI line.
- **#44–#47, draft housekeeping.** The combined branch passed all tests. The four standalone PRs were still drafts. Check the exact head and PR evidence before marking one ready. #44 and #45 have screenshots in their branch histories. The #46 API rejections were checked on its preview. #47 was checked with a delayed nearby-stop load. Publish any missing evidence required by the original plan.
- **P2-03, scheduled waits (partly done on the review branch).** Every plan option now carries `waitSource: "live" | "scheduled"`. The bundle only has first/last departure windows per stop (`stopDepartures`) and no full timetable or headways, so a `scheduled` option keeps `waitMinutes` and `totalMinutesEstimate` null and the card shows just "Scheduled". Real scheduled times need `scripts/gtfs-build.mjs` to emit per-stop departure times from `gtfs_si.zip`. That needs network access to MTA and a bundle-size decision, so it is not done.
- **P4-08, offline treatment (done on the review branch, mocked data).** Arrivals banner reads "Offline · times from 7:41 PM" using the last successful batch load, rows show "As of 7:41 PM" while offline, and both Arrivals and Plan refresh on reconnect. Plan banner shows the last plan time, or "Offline · trip planning needs a connection" when there are no results. Covered by `test/e2e/arrivals-offline.spec.ts` using mocked API responses.
- **Later phases.** P3-06, P4-06, and the remaining Phase 5–8 work are in the plan. Re-audit Phase 6 against #48 before opening new platform PRs. Its API quota, cache normalization, validation, and GTFS refresh work already exists on `main`.

## Jake’s decisions to carry forward

- Keep the compact Arrivals cards and their visibility. Map stop clustering is separate from merging Arrivals cards.
- Keep “Plan a trip” on the empty Arrivals screen. Planner origin walk may widen from 0.5 to 0.75 mi only when nothing is found at 0.5 (done in `relaxDestWalkIfNeeded`). Arrivals stays at 0.5 mi.
- **Empty Arrivals is common, not a St George quirk (checked 2026-12-04).** SIM is express with sparse stops. With the 0.5 mi rule, St George ferry, Stapleton, Great Kills, Tottenville, South Beach and Todt Hill have no stops, while Port Richmond (6), Willowbrook (11) and Mariners Harbor (4) do. About 83% of sampled points in SIM-served areas have none. Any Arrivals empty-state work must treat "no stop within 0.5 mi" as the normal case on most of the island. Jake approved the fix: when nothing is within 0.5 mi, Arrivals shows the nearest 3 stops at any distance with miles and walk time (`findNearbyOrNearestSimStops`, `beyondRange` on `/api/stops/nearby`).
- Jake approved a squash merge of the combined review branch (#49) and of fix #51. The old review preview URL no longer exists; production is `https://statentransit.statentransit.workers.dev` and the Cloudflare account is named `statentransit`. The MTA key is already a Worker secret there (never store it in git).
- Approved extras: next-service line when no direct trip is running, and a simple “SIM” favicon (`client/public/favicon.svg`). Keep the current route palette.
- Keep the planner’s existing no-direct-trip UI while the additional next-service line awaits approval.
- Keep the current route palette unless Jake chooses the blue-only treatment. The plan has a palette-preserving line-weight/casing option for review.
- Keep the mobile Plan map below the results. Use “St George” in the planner. Recent trips and suggestion chips remain optional.
- Use the [Figma design](https://www.figma.com/design/al1NWzoJefnIv0R5MkKXQs) and `client/styles/tokens.css`. Jake supplied a header screenshot in the original chat. Ask for the original Figma frames if visual work requires them and the agent cannot access them. Larger visual changes use the shared preview for approval. The favicon/OG concept needs its preview before merge.
