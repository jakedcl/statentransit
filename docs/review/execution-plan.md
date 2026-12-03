# Staten Transit: Codex execution plan

> Historical audit and task definitions. The branch and PR details below are the original baseline. Read the [current agent handoff](./agent-handoff.md) for current refs, PR status, and decisions.

Repo: `jakedcl/statentransit` (private). Prod: statentransit.dcldev.com. Worker: Hono `/api/*`; UI: Preact + Vite, phone-first, MTA blue, SIM express only, config-driven.
Baseline for this plan: PR #31, branch `lurk/ui-polish-523d`, head `c4e3d43` (open, CI green). Main is at `60ebe51` (PR #29).
Preview audited: https://lurk-ui-polish-523d-statentransit.statentransit.workers.dev (Chromium, 390×844 and 1280×800, geolocation Staten Island and Flatiron, real data, Wed 1:40 PM ET).
Design source: Figma https://www.figma.com/design/al1NWzoJefnIv0R5MkKXQs. Spec: `design-assets/statentransit/build-spec.md`. Mockups: `mockups/*.png`.

---

## Rules for Codex

1. **Never merge.** Open PRs, report the head SHA, stop. Only merge when Jake writes the word "merge" for that PR. Squash only (repo rule in `AGENTS.md`).
2. **No big visual restyle without preview approval.** Anything marked `[VISUAL]` ships to a preview branch first. Send Jake the preview link plus screenshots and wait. Bug fixes that make the UI match the Figma spec do not need approval. New looks do.
3. **Follow the Figma tokens, nothing else.** `client/styles/tokens.css` is the source: `--c-accent #0039A6`, Inter 400/600/700 (`@fontsource/inter`), radii `--r-sm 8 / --r-md 12 / --r-pill 999`, 4px spacing scale, 44px `--tap`, `--fs-1 15/20`, `--fs-2 13/16`, `--fs-num 32`. No new hex colors, font sizes or radii in component CSS. Remove the "Legacy aliases" block only in a task that migrates their last user.
4. **Keep the Arrivals cards as they are** (compact StopCard + ArrivalRow). Only the bugs listed in phase 4 may change them.
5. **Small PRs.** One phase task, or a few tightly related tasks, per PR. Target under 400 changed lines, excluding generated JSON and screenshots. Branch names `codex/<task-id>-<slug>`. Base on `main` once PR #31 is merged; until then base on `lurk/ui-polish-523d`.
6. **Run before every PR:** `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`. Paste the results into the PR body.
7. **Every UI task needs real screenshots** from Chromium (mobile 390×844 and desktop 1280×800) attached to the PR, taken against real data on the preview, not mocks. Look at them. If something looks off, fix it before opening the PR.
8. **No secrets.** `MTA_BUSTIME_API_KEY` stays server-side. Never log it or ship it to the client.
9. **SIM-only stays config-driven.** No hardcoded "SIM" or route lists in components. Use `config/scope.ts`, `config/route-marker-label.ts`, `config/nyc-area.ts`.
10. **Copy rules** (spec section 4 and 6): one line plus one fix per state. No explainer sentences, no repeated labels, no "—min". Where the spec's copy is "final", use it verbatim.
11. **Do not change `src/data/*.json`** by hand. Regenerate only through `npm run gtfs:build`.
12. **Verification harness.** For preview/prod checks, API calls need an `Origin` header that matches the host. Playwright on the box: `executable_path="/usr/bin/google-chrome"`, `args=["--no-sandbox"]`, geolocation `40.6437,-74.0777` (St George), `40.6087,-74.1530` (Willowbrook, has SIM stops), `40.7410,-73.9897` (Flatiron).
13. If a task's acceptance criteria can't be met, or the fix needs a call Jake hasn't made, stop and write it in the PR description. Don't improvise.

Effort key: **S** under 2 h, **M** half a day, **L** a day or more. `BLOCKED` = needs Jake's decision first (list in Phase 9).

---

## What I saw (audit summary, evidence for the tasks below)

| # | Finding (preview @ `c4e3d43`) | Evidence |
|---|---|---|
| A | **Typing in "From" jumps focus to "To" after the first character.** Typing "Flatiron" produced From = `F`, To = `latiron`. A rider cannot change the start. Root cause: the `useEffect` on `[startLocate]` in `TripPlannerPage.tsx` calls `document.getElementById("trip-end")?.focus()` every time `startLocate` changes, and `onInput` sets it to `"idle"`. | Playwright `press_sequentially`; network showed `geocode?q=latiron`. |
| B | After a To suggestion is chosen, the suggestion list re-opens with the chosen label (the "stray destination chip(s)"). The suggestion effect re-runs because `endQuery` changed and `activeField` is null. On desktop 3 stale rows sit above the result card. | `m-plan-results.png`, `d-plan-real.png`. |
| C | Result card doesn't match the mockup: the big number is **total trip time** ("74 min"), not minutes until the bus leaves; no stop names in steps; green live footer text (`--c-live` is "dot only, never text"); the footer says "Live" even for non-live data; when `waitMinutes` is null the card shows no minutes and no arrive time. | `ResultCard.tsx`; `plan-mobile.png` vs `m-plan-real.png`. |
| D | Desktop `/plan` is a 432px centered column. The map is a thin sliver at the right edge or missing. Spec: 400px left panel + map filling the rest. Desktop `/` is also a centered 420px column (spec: 400px panel + map). | `d-plan.png`, `d-plan-real.png`, `d-home.png`. |
| E | From label shows "Flatiron District, New York County" (should be "Flatiron") and "Saint George" (should be "St George"). To suggestions are mis-cased: "College Of Staten Island" (should be "College of Staten Island") and duplicated ("College Of Staten Island / Victory Blvd" twice). The first suggestion is a 3-line geocoder address. | `m-plan-to-suggest.png`, `m-plan-real.png`. |
| F | Arrivals rows say "27 min min". `formatMinutes()` returns `"27 min"` and `ArrivalRow` appends a `min` unit span. Stop sheet inherits the same typo. | `m-home-sim-top.png`. |
| G | Planner says "No good direct SIM route" even when a SIM stop is 3–4 min from the destination: Flatiron → Victory Blvd/Forest Ave, St George → Flatiron, Tottenville → Wall St (all return `noGoodRoute` with a nearest stop 3–4 min walk, e.g. `E 23 ST/BROADWAY`, SIM31/SIM33C). At midday most SIM service runs one direction, so the `runningByDirection` filter removes everything. The rider only sees "No direct SIM for this trip." | `curl /api/trip/plan` at 1:41 PM ET. |
| H | Map opens at about zoom 9 over the whole NYC/NJ region on both phone and desktop (the lines are a small multicolor knot). Mockups show a close-up of Staten Island with accent-blue lines. 27 colored lines overlap. | `m-map.png`, `d-map.png`, `map-mobile.png`. |
| I | Map: "Loading buses…" still showing after 6–8 s on first load (`/api/vehicles` takes about 1.1 s but wasn't requested within 8 s in one run; in another it had loaded by 15 s). Stop markers have no accessible name. Hover tooltip is raw MTA uppercase ("VICTORY BLVD/WILLOWBROOK PK"). Stop card "Refresh arrivals" is an unstyled grey native button. | `m-map-stop.png`, DOM scan of `.network-stop-marker`. |
| J | Home at St George (ferry terminal): "No SIM stops within a half mile on your commute side." with an underlined "Plan a trip" link-button. Spec copy: "No SIM stops within 0.5 mi." + secondary "Show nearest". | `m-home.png`. |
| K | Arrivals: 10 parallel `/api/stops/:id/monitoring` calls on load. Near-identical stops "Victory Blvd / Willowbrook Pk" and "…Park" show as separate cards, one saying "No SIM buses showing right now." | network log, `m-home-sim.png`. |
| L | Header: mobile shows plain "ST" text (mockup: 28px white circle with blue "ST"); desktop shows both the "ST" mark and the wordmark and pushes the pills to the far right (mockup: wordmark then pills). | `d-home.png` vs `arrivals-desktop.png`. |
| M | Platform: `/favicon.ico`, `/robots.txt` and `/api/nope` all return `200 text/html` (SPA fallback). No favicon, no OG/description meta, no manifest. `isAllowedBrowserRequest` ends in `return true`, so a missing Origin/Referer passes, and any `*.workers.dev` origin is allowed. Rate limit uses a non-atomic Cache API counter. No security headers visible. `/stop/203608` shows the title "Stop 203608" (the name isn't looked up). | `curl` checks. |
| N | State copy differs from the spec: offline banner, error text, error button variant (see Phase 5). Loading on Plan is text ("Planning your trip…") instead of skeleton cards. | `s-*.png`. |
| O | Fonts: Inter is already loaded via `@fontsource/inter` (400/600/700, latin). The "Nunito vs Inter" question is resolved in code. Only verify nothing still references Nunito/Arial. | `rg Nunito` is empty. |

Screenshots from this audit: `design-assets/statentransit/audit-shots/*.png` (box). Re-take them after each phase.

---

## Phase 0: Merge and baseline (blocked on Jake saying "merge")

### P0-01: Land PR #31
- **Files:** none.
- **Status:** BLOCKED on Jake. Codex does not merge.
- **Acceptance:** Jake has written "merge". Squash-merge PR #31 with the head SHA pinned. Then confirm prod `/`, `/plan`, `/map`, `/api/health`, `/api/network/map`, `/api/vehicles` return 200 and Workers Builds is green.
- **Verify:** after merge, run the Phase 7 smoke script against `https://statentransit.dcldev.com`.
- **Effort:** S

### P0-02: Confirm the preview is built from the PR head
- **Files:** none (CI check).
- **Acceptance:** the Workers Builds check for `c4e3d43` (or the newest head) is green and the preview shows the Figma From/To bar. The checks list I read showed a Workers Builds run at 17:46 UTC and no newer one. If the preview is stale, push an empty commit or retrigger the build.
- **Verify:** compare `curl -s <preview>/ | rg 'assets/index-'` hash against the `npm run build` output of the head commit.
- **Effort:** S

---

## Phase 1: Plan page, must-fix bugs (P0)

### P1-01: Stop the From field stealing focus
- **Files:** `client/pages/TripPlannerPage.tsx`.
- **Change:** the focus effect on `[startLocate]` must run once on mount only (autofocus To, or From when location is denied). Remove it from the dependency path of `onInput`. Never call `.focus()` from a state change that the user caused by typing.
- **Acceptance:**
  - Typing "Flatiron" into From via real keystrokes gives From = "Flatiron" and To unchanged.
  - Denied location: From is empty and focused on load, with no sentence.
  - Located: To is focused on load.
  - Tapping the locate icon re-fills From and moves focus to To.
- **Verify:** Playwright `press_sequentially("Flatiron", {delay: 60})` in `#trip-start`, assert `input_value` of both fields. New e2e `test/e2e/plan-fields.spec.ts` (mock `/api/geocode*` for determinism, plus one non-mocked run).
- **Effort:** S

### P1-02: Kill the stale suggestion list after a pick
- **Files:** `TripPlannerPage.tsx`.
- **Change:** a suggestion fetch must only run for text the user typed. After `applySuggestion`, set a `justPicked` ref (or compare against the picked label) and skip the fetch; clear `suggestions`. Also ignore out-of-order responses (use an incrementing request id or `AbortController`, because the geocode and stop calls race).
- **Acceptance:**
  - After picking a destination, no suggestion rows are visible anywhere (mobile and desktop).
  - Typing again reopens suggestions.
  - Typing quickly never shows results for an older query.
- **Verify:** e2e: pick To, wait 2 s, `expect(page.locator(".plan-suggestion")).toHaveCount(0)`. Unit test for the "skip when value equals picked label" helper.
- **Effort:** S

### P1-03: Pressing a suggestion plans immediately, and the planner can't be blocked
- **Files:** `TripPlannerPage.tsx`.
- **Change:** `planningRef` currently drops any plan request that starts while another is loading (swap or a new pick during loading is ignored). Replace it with a request id: the newest request wins and older responses are discarded. Keep "no Plan trip button" (spec). Enter on typed text takes the top suggestion (already works).
- **Acceptance:** Swap during loading re-plans with the swapped endpoints. Only the latest result is shown. No duplicate `/api/trip/plan` calls for one pick.
- **Verify:** e2e with a delayed route mock (first response 2 s, second instant): final UI matches the second request.
- **Effort:** S

### P1-04: Short, correct labels
- **Files:** `client/lib/plan-labels.ts`, `client/lib/mta-label.ts`, `config/place-label.ts`, `test/plan-labels.test.ts`, `test/mta-label.test.ts`.
- **Change:**
  - `shortPlaceLabel`: drop trailing county ("New York County", "Richmond County", "Kings County"), ZIP codes and "USA"/state; drop a trailing "District" for neighborhood labels; "Saint" → "St" (MTA style; no period); cap at the first two comma parts.
  - Server neighborhood names: "Flatiron District" → "Flatiron" in `MANHATTAN_NEIGHBORHOODS`; "St. George" → "St George" for consistent style.
  - `titleCaseMtaLabel`: keep small words lowercase except at the start ("of", "the", "at", "and", "to", "via", "on", "in"); keep street abbreviations ("Av", "St", "Blvd", "Pkwy"); keep roman/ordinal tokens (1st, 2nd, "SI"); return `""`, not `"—"`, for empty input.
  - Geocoder labels like "College Of Staten Island & Victory Boulevard, Loop Road, Staten Island, Richmond County, New York, 10314": reduce to the venue/street part plus borough, max about 40 chars with CSS ellipsis (1 line).
- **Acceptance:** From shows "Flatiron" for 40.741,-73.9897 and "St George" at the ferry. To suggestions read "College of Staten Island / Victory Blvd". No "—" placeholder anywhere. Unit tests cover at least 12 label cases, including the three above.
- **Verify:** unit tests, plus the Playwright screenshot of `/plan` at both coordinates.
- **Effort:** M

### P1-05: Dedupe and rank suggestions
- **Files:** `client/lib/trip-suggestions.ts`, `test/trip-suggestions.test.ts`.
- **Change:** dedupe case-insensitively on the displayed label and by coordinates (within about 25 m); stops before addresses when the query looks like a stop (contains "/" or a street abbreviation); max 6 rows; each row is one line (ellipsis), 44px min height; show a muted second line ("Bus stop" or "Staten Island") only if it fits the 44px row.
- **Acceptance:** "College of Staten Island" yields no duplicate rows. Rows are one line each at 390px. Keyboard: Up/Down moves an active row, Enter picks it, Escape closes.
- **Verify:** unit test with the exact duplicated input from the audit; e2e for the keyboard flow.
- **Effort:** M

### P1-06: ResultCard matches the mockup
- **Files:** `client/components/plan/ResultCard.tsx`, `client/styles/plan.css`, `client/lib/types.ts` (no change expected: `boardStopName`/`alightStopName` already exist), `test/e2e/plan-result.spec.ts`.
- **Change (spec `ResultCard` + `plan-mobile.png`):**
  - Top row: `RouteBadge` + "Arrive 7:12 PM" (fs-1/600) on the left; on the right the **minutes until the bus leaves** (`waitMinutes`) in `--fs-num` 700, tabular-nums, with a small "min" (fs-2 muted) on the baseline. Not the 74-minute total.
  - When `waitMinutes` is 0 show "Now" (fs-1/600, accent). When it is null hide the number and use "Arrive about …" only if `totalMinutesEstimate` is not null; otherwise show "Scheduled" and hide the arrive time. Never render "—".
  - Steps, each with a 20px Lucide icon, a title line and a muted detail line:
    1. Walk icon · `{boardStopName}` (Title Case) · "Walk 4 min · board here"
    2. Bus icon · `{alightStopName}` · "Ride 51 min · get off here"
    3. Walk icon · "Walk 9 min to destination" (no stop title, per mockup)
  - Footer (fs-2, `--c-text-muted`, no green): "Live · next 6:58, 7:20" when `nextArrivals` has live items; "Scheduled · next 7:40" otherwise. A green 8px dot only before "Live", never green text.
  - Card: bg, 1px `--c-line`, `--r-md`, padding 16, gap 12. Selected state is a 2px accent border. The whole card is one 44px+ button with `aria-pressed`.
  - `aria-label` on the card: "SIM33C, arrives 7:12 PM, leaves in 4 minutes, live".
- **Acceptance:** at 390px the card is pixel-close to `plan-mobile.png` (badge, arrive, minutes, three steps with stop names, footer). No `--c-live` text color. Long stop names wrap to at most 2 lines.
- **Verify:** Playwright screenshot of Flatiron → College of Staten Island (use geolocation 40.7410,-73.9897 and pick "College of Staten Island / Victory Blvd"); compare against the mockup by eye and add an e2e asserting the board stop name text is visible and the footer has no `rgb(0, 147, 60)` text color.
- **Effort:** M

### P1-07: Desktop Plan layout: 400px panel + map
- **Files:** `client/pages/TripPlannerPage.tsx`, `client/components/TripPlanMap.tsx`, `client/styles/plan.css`, `client/styles/map.css`, `client/App.tsx` (add a `plan` mode class like `mapMode`).
- **Change:** at ≥1024px, `/plan` is a full-bleed two-column layout under the 64px header: left panel `--panel-w` 400px (`--c-surface`, 1px right border, own scroll) holding the fields bar, suggestions, status and result cards; the map fills the rest. Before a result exists the map shows the Staten Island + Manhattan overview with no route. With a selected option: accent 6px route line, board and alight `StopDot`s, You dot, and the live bus marker (poll `/api/routes/:ref/vehicles` already used). Selecting another card updates the line and fits the bounds (padding 48). Mobile (<1024px): panel only, map below the cards (keep) and 280px tall.
- **Acceptance:** at 1280×800 the panel is 400px, the map fills the remainder with no scrollbars on the page body, and the route line fits in view. No sliver map. Mobile layout unchanged apart from the fixes above.
- **Verify:** Playwright 1280×800 screenshot of results (compare `plan-desktop.png`); e2e asserts `.plan-panel` width 400 ±1 and the Leaflet container width > 700.
- **Effort:** L `[VISUAL]` (matches the approved Figma, so a preview check is enough, no restyle)

### P1-08: Plan loading, error and no-route states per spec
- **Files:** `TripPlannerPage.tsx`, `client/components/ui/StateBlock.tsx`, `client/styles/plan.css`.
- **Change:** loading = 2 skeleton ResultCards (`--c-line` blocks), no "Planning your trip…" text; `aria-busy` on the list. Error = "Couldn't plan this trip." + primary "Retry" (note: straight apostrophe or typographic ’ consistently across the app: pick ’). No route = "No direct SIM for this trip." + secondary "Change start" (focuses From). The computed `noRouteDetail` is currently dropped; see P2-02 for what to surface.
- **Acceptance:** each state renders one line plus one button; skeletons match card height; Retry re-runs the same request.
- **Verify:** e2e with route mocks returning 500, `options: []`, and a 3 s delay (screenshot each).
- **Effort:** S

### P1-09: Combobox accessibility for the fields
- **Files:** `client/components/ui/SearchField.tsx`, `TripPlannerPage.tsx`, `client/components/WhereToBar.tsx`.
- **Change:** the input gets `role="combobox"`, `aria-expanded`, `aria-controls` (the listbox id), `aria-activedescendant`; list items use `<li role="option" id=…>`, not buttons-with-role-option nested in `li`; the `aria-labelledby` must not hide the placeholder or value from AT (use the label plus `aria-label` for locate button state "Locating…"); the From input must not toggle `readOnly` (use a display-only value until focused, so Playwright and AT can both edit it). Announce "N suggestions" in a polite live region.
- **Acceptance:** axe-core run on `/plan` (empty, with suggestions, with results) has zero serious/critical violations.
- **Verify:** add `@axe-core/playwright` as a devDependency (lightweight, approved dev-only) and an e2e `a11y.spec.ts`.
- **Effort:** M

---

## Phase 2: Planner quality (server + copy)

### P2-01: Cap absurd walks and rank sensibly
- **Files:** `config/trip-planner.ts`, `config/walking.ts`, `src/routes/trip-plan-routes.ts`, `test/trip-planner*.test.ts`.
- **Change:** add `TRIP_MAX_WALK_LEG_MINUTES = 20` (config, not magic number) and `TRIP_MAX_WALK_TOTAL_MINUTES = 30`. Drop candidates where either leg or the sum exceeds the cap, even after the destination relax step (the relax radius 0.6 mi × 1.3 street factor is already about 17 min plus buffer). Rank by `total` with a penalty for walk minutes over 10. The ride estimate stays "stops × 2.2 min", but show "about" where it's a guess (see P2-04). Keep max 3 options in the UI (already sliced).
- **Acceptance:** no option the API returns has a walk leg over 20 min. A fixture test with a 63-minute-walk candidate asserts it is dropped. Existing planner tests still pass.
- **Verify:** vitest with a handcrafted bundle; `curl` check on 6 O/D pairs including the audit pairs (Flatiron → Great Kills, Tottenville → Wall St).
- **Effort:** M

### P2-02: Say why there is no route, and when service returns
- **Files:** `src/routes/trip-plan-routes.ts`, `src/gtfs/route-status-core.ts`, `client/pages/TripPlannerPage.tsx`, `client/lib/types.ts`, `test/trip-plan-verification.test.ts`.
- **Context:** at 1:41 PM ET these all returned `noGoodRoute` even though a SIM stop is 3–4 min from the destination: Flatiron → Victory Blvd/Forest Ave (`MARTLING AV/BROOKSPOND PL`, SIM35), St George → Flatiron (`E 23 ST/BROADWAY`, SIM31/SIM33C), Tottenville → Wall St (`WATER ST/WALL ST`, SIM35). Cause: `runningByDirection` excludes directions not in service now (SIM peak-direction service), so the geometry is fine and the time is wrong.
- **Change:** (a) in the empty-result branch, re-run candidates **without** the running filter. If that yields candidates, return `noGoodRoute: true`, `reason: "not_running"` and `nextServiceAt` (scan forward from `now` in 10 min steps up to 24 h with `computeRouteStatusFromBundle`, returning the first running time for the candidate route/direction). Otherwise `reason: "no_stops_nearby"`. (b) Client: keep the spec line "No direct SIM for this trip." + "Change start", and add one muted fs-2 line only when `reason === "not_running"`: "Next SIM on this trip: 5:55 AM." (BLOCKED for the extra line, see D4; without approval ship the server fields and keep the UI as is.) (c) Add an optional `at` (ISO) param validation: `new Date(at)` must be valid, otherwise 400, never a NaN date.
- **Acceptance:** the three audit pairs return `reason: "not_running"` with a `nextServiceAt` in the future at midday; a pair like Flatiron → a point with no SIM stops within 0.6 mi returns `reason: "no_stops_nearby"`. Invalid `at` returns 400.
- **Verify:** vitest with a fixed `at` (a Tuesday 1:00 PM and a Tuesday 6:30 AM) asserting which pairs route in each case.
- **Effort:** L (UI line BLOCKED on D4)

### P2-03: Make "no wait data" honest
- **Files:** `src/routes/trip-plan-routes.ts`, `ResultCard.tsx`.
- **Context:** Willowbrook → Midtown returned an option with `waitMinutes: null` and `totalMinutesEstimate: null` (no live SIRI at that stop), so the card had no arrive time and no minutes.
- **Change:** when live wait is unknown, fall back to the GTFS schedule headway (next scheduled departure at the board stop for that route/direction from `gtfsSchedule`, if the bundle has stop times; if it doesn't, estimate from the route's `headwayMinutes` if present). Mark the option `waitSource: "schedule" | "live"` and render "Scheduled · next 7:40" in the footer; the minutes number is the scheduled wait.
- **Acceptance:** no option renders without an arrive time unless the schedule has no data, in which case the card shows the footer "Scheduled" and hides both numbers. `waitSource` is present on every option.
- **Verify:** vitest with a null-live fixture; e2e mock of that payload.
- **Effort:** M

### P2-04: Ferry and walk radius (St George)
- **Files:** `config/trip-planner.ts`, `config/nearby-sim-stops.ts`, `client/pages/Home.tsx`.
- **Context:** At the St George ferry the Arrivals page is empty ("no SIM stops within a half mile"); the origin walk limit is 0.5 mi.
- **Change:** BLOCKED on D6. Proposal: raise `TRIP_ORIGIN_WALK_MAX_MILES` to 0.75 for the first pass only if no candidate is found at 0.5 (same relax pattern as the destination), with the same 20-min leg cap from P2-01; keep Arrivals at 0.5 mi.
- **Acceptance:** per D6.
- **Verify:** vitest with St George coordinates.
- **Effort:** S

### P2-05: Request validation and abuse limits on the planner
- **Files:** `src/routes/trip-plan-routes.ts`, `src/routes/geocode-routes.ts`, `src/security/*`.
- **Change:** round coordinates to 4 decimals before using them as cache keys; reject non-numeric/NaN/`Infinity` (already done) and an invalid `at`; cap `q` length to 100 chars on the geocode routes and return 400 over that; 429 responses include `Retry-After`.
- **Acceptance:** unit tests for each rejection.
- **Verify:** vitest.
- **Effort:** S

---

## Phase 3: Map and stop sheet

### P3-01: Initial view that matches the mockup
- **Files:** `client/components/NetworkMap.tsx`, `client/pages/NetworkMapPage.tsx`, `config/network-map.ts`.
- **Change:** do not fit to all route geometry (that gives the zoom-9 NYC/NJ view). Initial view: (1) if a stored/live user location is inside the service area, center on it at zoom 13; (2) otherwise fit the Staten Island bounding box from config (add `NETWORK_MAP_INITIAL_BOUNDS`). Set `minZoom` 9, `maxBounds` to the service area padded 0.2°. Call `map.invalidateSize()` before fitting when the container resizes (this was the earlier size-0 bug; keep the existing e2e).
- **Acceptance:** `/map` on a phone with no geolocation opens on Staten Island at about zoom 12–13 with route lines visible. With location it centers on the You dot. The existing e2e asserting polylines exist and zoom > 8 still passes, and a new assertion checks the map center is within 0.15° of Staten Island.
- **Verify:** Playwright screenshots mobile and desktop, default, no geolocation and with geolocation.
- **Effort:** M

### P3-02: Line colors and weight
- **Files:** `config/route-palette.ts`, `client/components/NetworkMap.tsx`, `client/styles/map.css`.
- **Change:** BLOCKED on D2 (spec says accent at 30%; current build uses a per-route palette). If Jake picks the spec: lines `--c-accent` at 30% opacity, 4 px; the selected or hovered line 100% and 6 px; markers keep the route number. If Jake keeps the palette: reduce the weight to 3 px, add 1 px white casing so overlapping lines read, and render selected lines on top.
- **Acceptance:** per D2; overlapping lines on the Victory Blvd corridor stay distinguishable.
- **Verify:** screenshots at zoom 12 around Willowbrook (40.6087,-74.1530).
- **Effort:** M `[VISUAL]`

### P3-03: Stops: accessible, merged, correct names
- **Files:** `client/components/NetworkMap.tsx`, `client/lib/network-map-stop-clusters.ts`, `client/components/map/MapMergedStopCard.tsx`, `test/network-map-stop-clusters.test.ts`.
- **Change:** each stop marker `<button>` with `aria-label="{Title Case name}, {routes}"`, 44px hit area (14px visible dot per spec), `tabindex=0`, Enter/Space opens the card. Hover/focus tooltip uses `titleCaseMtaLabel`. Merge stops at the same physical place across lines (already clustering; add a regression test for "Victory Blvd/Willowbrook Pk" vs "…Park" within 40 m so they become one marker). Tapping the map dismisses the card; Escape closes.
- **Acceptance:** keyboard Tab reaches stop markers; the tooltip reads "Victory Blvd / Willowbrook Pk" and the merged marker lists every line serving it.
- **Verify:** e2e: tab to a marker, press Enter, card visible; unit test for the cluster merge.
- **Effort:** M

### P3-04: Stop sheet content bugs
- **Files:** `MapMergedStopCard.tsx`, `ArrivalRow.tsx`, `client/lib/format.ts`, `client/styles/map.css`.
- **Change:**
  - **"4 min min" typo:** make `formatMinutes` return only the number (or "Now") for the big number, and render the "min" unit once. Update every caller (`ArrivalRow`, `StopCard`, `RouteAtStop`, `ResultCard`, plan). See P4-01 for the Arrivals fix; implement once, share.
  - **Duplicate SIM3C rows:** `mergeArrivals` concatenates arrivals from every merged stop ID. The same vehicle/trip appears at both stop IDs. Dedupe on `tripId`/`vehicleRef` + `routeShortName` + rounded `expectedArrivalTime` (30 s), falling back to route + destination + minutes.
  - Group by route with one `RouteBadge` header per route and plain rows under it (no repeated badge per row); show the next 2 arrivals per spec; "Live · Some seats · then 12, 18" detail line.
  - Replace the grey native "Refresh arrivals" button with the secondary `Button`, or drop it: polling already runs (usePolling); show "Updated 15s ago" as muted text.
  - Empty stop: "No SIM buses right now." (one line) and nothing else.
- **Acceptance:** tapping a stop with SIM3C shows exactly one SIM3C row per distinct bus; no "min min"; the card matches `MapCard` spec (328px wide on desktop, top-right; above the sheet on mobile).
- **Verify:** unit test of `mergeArrivals` with duplicated fixtures; Playwright screenshot of a tapped stop at Victory Blvd/Willowbrook.
- **Effort:** M

### P3-05: Faster first paint of buses
- **Files:** `client/pages/NetworkMapPage.tsx`, `client/hooks/useVisiblePolling.ts`, `src/routes/network-routes.ts`.
- **Change:** start the first `/api/vehicles` request at mount in parallel with `/api/network/map` (don't gate it on the map or the sheet). Replace the "Loading buses…" sheet text with a quiet "Updated 15s ago" and no text while loading (spec: no spinner text). Show a muted "Couldn't load buses." only after the request fails twice. Keep 30 s polling plus tab-focus refresh.
- **Acceptance:** the first vehicles request starts within 200 ms of navigation; buses show on a normal connection within about 2 s.
- **Verify:** Playwright records the time of the first `/api/vehicles` response relative to navigation; assert under 3 s.
- **Effort:** S

### P3-06: Locate button, sheet, legend polish
- **Files:** `client/components/ui/Icons.tsx`, `client/components/map/*`, `client/styles/map.css`.
- **Change:** the locate icon should be Lucide `locate-fixed` (the current icon reads as a sun); desktop panel max height `calc(100dvh - var(--header-h) - 48px)`, and collapsed by default when more than 12 lines (27 chips fill the screen); group chips by family but keep 44px chips; persist toggles in localStorage (spec); the "Lines · 7 of 27 on" summary like the mockup.
- **Acceptance:** desktop map first view isn't mostly covered by the panel; icon matches Lucide; toggles persist across reload.
- **Verify:** screenshots desktop and mobile, plus an e2e reload test.
- **Effort:** M `[VISUAL]` (panel size change; preview first)

---

## Phase 4: Arrivals / home (keep the compact cards)

### P4-01: Fix "27 min min" and truncated destinations
- **Files:** `client/components/ArrivalRow.tsx`, `client/lib/format.ts`, `client/styles/arrivals.css`, tests that assert text.
- **Change:** one "min" per row. 0 or less shows "Now" (spec; currently "Due"). Destination gets the remaining width with a 1-line ellipsis and `title`; if it truncates below 12 characters, drop the unit span to a smaller size rather than clip the destination (the row currently shows "Mariners Harb…"). Keep the card size and look.
- **Acceptance:** screenshot shows "27 min  Mariners Harbor via N Gannon Av" with a single unit; `aria-label` on the minutes reads "27 minutes".
- **Verify:** update `test/e2e/arrivals-rehaul.spec.ts` to assert no `min min`; screenshot at 390 and 360px widths.
- **Effort:** S

### P4-02: Empty and error states copy
- **Files:** `client/pages/Home.tsx`, `client/components/ui/StateBlock.tsx`.
- **Change:** empty: "No SIM stops within 0.5 mi." + secondary "Show nearest" (BLOCKED on D5 for the nearest-stop behavior; until then keep "Plan a trip" but styled as `Button` secondary, not an underlined link). Error: "Couldn't load arrivals." + **primary** "Retry". Location off: "Location is off." + primary "Search a stop" (already correct).
- **Acceptance:** copy and button variants match spec section 4.
- **Verify:** e2e with mocked 500 on `/api/stops/nearby`; screenshots.
- **Effort:** S

### P4-03: Hide dead cards / merge twin stops
- **Files:** `client/pages/Home.tsx`, `client/components/StopCard.tsx`, `client/hooks/useArrivalsFeed.ts`, `config/nearby-sim-stops.ts`.
- **Change:** BLOCKED on D3 (Jake said keep the cards, so changing which cards show needs his OK). Proposal: stops with no SIM arrivals collapse into one muted line at the bottom ("3 more stops, no buses right now"); stops within 40 m with the same name (Pk/Park) merge into one card with combined arrivals.
- **Acceptance:** per D3.
- **Verify:** screenshot at Willowbrook (40.6087,-74.1530).
- **Effort:** M

### P4-04: One batched monitoring call
- **Files:** `src/routes/api.ts` (new `GET /api/stops/monitoring?ids=a,b,c`, max 12 ids), `client/lib/api.ts`, `client/hooks/useArrivalsFeed.ts`, `test/siri.test.ts`.
- **Change:** the page currently makes about 10 parallel `/monitoring` requests. Add a batch route that reuses the same per-stop cache and returns `{ [stopId]: payload }`; the client uses it on load and on the 30 s refresh. Keep the single-stop route for `/stop/:id` and the map card.
- **Acceptance:** Arrivals load issues 1 monitoring request instead of 10; per-stop failures return `null` for that stop, not a whole-request error.
- **Verify:** network count in Playwright; vitest for partial failure.
- **Effort:** M

### P4-05: Header per Figma
- **Files:** `client/components/ui/Header.tsx`, `client/styles/ui.css`.
- **Change:** mobile: 28px white circle with blue "ST" and the three pills (no wordmark). Desktop ≥1024px: wordmark "Staten Transit" (fs-1/600 white) followed by the pills, left-aligned like `arrivals-desktop.png` (not the mark plus wordmark with pills pushed to the far right). `aria-current="page"` stays on the active pill.
- **Acceptance:** matches `arrivals-mobile.png` and `arrivals-desktop.png` header crops.
- **Verify:** screenshots of `/` at both widths.
- **Effort:** S

### P4-06: Desktop Arrivals layout (400px panel + map)
- **Files:** `client/pages/Home.tsx`, `client/components/ArrivalsMapStrip.tsx`, `client/styles/arrivals.css`.
- **Change:** ≥1024px: 400px left panel (Where-to bar + stop list, own scroll) and a full-height map with a locate IconButton at bottom right (spec). Mobile unchanged.
- **Acceptance:** matches `arrivals-desktop.png`; no centered 420px column with a tiny map strip.
- **Verify:** 1280×800 screenshot.
- **Effort:** L `[VISUAL]`

### P4-07: Loading skeletons and first paint
- **Files:** `client/pages/Home.tsx`, `client/hooks/useArrivalsFeed.ts`, `client/styles/arrivals.css`.
- **Change:** on first paint show the last-known position from localStorage (already stored) and 2 skeleton StopCards; remove the "Finding nearby stops…" sentence (spec: no spinner text). The map strip shows land only until tiles load.
- **Acceptance:** no layout shift when cards arrive; no loading sentence.
- **Verify:** throttle network in Playwright (CDP `Network.emulateNetworkConditions`), screenshot at 300 ms.
- **Effort:** S

### P4-08: Offline copy and "as of" times
- **Files:** `client/components/ui/Banner.tsx`, `client/pages/Home.tsx`, `TripPlannerPage.tsx`, `client/hooks/useOnlineStatus.ts`, `ArrivalRow.tsx`.
- **Change:** banner text "Offline · times from 7:41 PM" (time of the last successful load); rows show "As of 7:41 PM" with no live dot while offline. The Plan banner uses the same copy. The banner is a full-width 44px bar under the header.
- **Acceptance:** `context.set_offline(true)` shows the exact copy with the right time; coming back online clears it and refreshes.
- **Verify:** e2e (`context.setOffline`).
- **Effort:** S

---

## Phase 5: Stop page, route page, 404 (the pages nobody looked at)

### P5-01: `/stop/:id` shows the real name and the new look
- **Files:** `client/pages/StopPage.tsx`, `client/styles/detail.css`.
- **Change:** the page title is "Stop 203608" for any stop that isn't in `DEFAULT_STOP_FAVORITES`, and the body was empty at 4 s. Fetch `/api/stops/:id` for the name (Title Case) and routes; render the same StopCard (embedded) with a 44px back IconButton labeled "Back"; empty state "No SIM buses right now." Use tokens, not legacy `--mta-blue`.
- **Acceptance:** `/stop/203608` titles "South Gannon Av / Willowbrook Rd" and shows arrivals or the empty line.
- **Verify:** Playwright screenshot; e2e.
- **Effort:** M

### P5-02: `/route/:id` restyle and states
- **Files:** `client/pages/RoutePage.tsx`, `client/styles/detail.css`.
- **Change:** use `RouteBadge`, 44px segmented control "Buses / Map", rows ≥44px, real titles (Title Case), "7 live" as muted text with a live dot only, error + Retry state. Back button 44px with a label. Alerts chip uses `AlertChip`.
- **Acceptance:** all tap targets ≥44px (assert with `boundingBox()` on every `button, a`), no legacy tokens used.
- **Verify:** screenshots; e2e tap-target sweep (see P8-04).
- **Effort:** M `[VISUAL]` (restyle of an existing page to tokens; preview first)

### P5-03: 404 page
- **Files:** `client/App.tsx`.
- **Change:** one line "That page isn't here." + secondary "Go to Arrivals" `Button`; `document.title` "Not found · Staten Transit".
- **Acceptance:** per copy.
- **Verify:** screenshot of `/nope`.
- **Effort:** S

### P5-04: Error boundary
- **Files:** `client/App.tsx`, new `client/components/ErrorBoundary.tsx`.
- **Change:** a Preact error boundary around the routes showing "Something broke." + primary "Reload". Lazy chunk load failure (`TripPlanMap`, `NetworkMap`) shows "Couldn't load the map." + "Retry".
- **Acceptance:** throwing inside a page shows the boundary, not a white screen.
- **Verify:** e2e that injects a throw through a test-only query flag, or a unit render test.
- **Effort:** S

---

## Phase 6: Platform, security, performance

### P6-01: Favicon, meta, OG, manifest
- **Files:** `client/index.html`, new `client/public/` (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png` 180, `icon-192.png`, `icon-512.png`, `og.png` 1200×630, `manifest.webmanifest`, `robots.txt`), `vite.config.ts` (`publicDir`).
- **Change:** blue (`#0039A6`) rounded square with a white "ST" (matches the header mark). `<meta name="description" content="Live SIM express bus arrivals for Staten Island.">`, `og:title/description/image/url/type`, `twitter:card=summary_large_image`, `apple-mobile-web-app-title`. Manifest `name`, `short_name` "Staten Transit", `display: standalone`, `theme_color #0039A6`, `background_color #F4F6FA`. `robots.txt`: `User-agent: *`, `Allow: /`, `Disallow: /api/`. Note `/api/*` already sends `X-Robots-Tag: noindex`.
- **Acceptance:** `curl -I /favicon.ico`, `/robots.txt`, `/manifest.webmanifest` return 200 with the right content types (not `text/html`). Lighthouse "installable" passes. Link preview renders in a Slack/iMessage unfurl check (inspect the tags with curl).
- **Verify:** `curl` checks in the e2e smoke; screenshot of the tab/home-screen icon at 180 px.
- **Effort:** M `[VISUAL]` (new icon: show Jake the icon first)

### P6-02: Real 404s for unknown API routes and assets
- **Files:** `src/index.ts`, `src/routes/api.ts`.
- **Change:** add `api.all("*", c => c.json({ error: "not_found" }, 404))` after the routes. Static assets with a file extension that are missing return 404, not the SPA HTML (only extension-less paths fall back to the SPA).
- **Acceptance:** `/api/nope` returns 404 JSON. `/favicon.ico` after P6-01 returns the icon; `/missing.png` returns 404.
- **Verify:** vitest on the Hono app with a fake `ASSETS`.
- **Effort:** S

### P6-03: Make the origin guard real
- **Files:** `src/security/origin.ts`, `test/origin.test.ts`.
- **Change:** `isAllowedBrowserRequest` ends in `return true`; requests with no Origin/Referer/known Host pass. Also any `*.workers.dev` host passes, so another person's worker could call this API from a browser. Change to: allow `statentransit.dcldev.com`, `statentransit.statentransit.workers.dev`, `*-statentransit.statentransit.workers.dev` (preview pattern), localhost; for requests with no Origin and no Referer allow only `Sec-Fetch-Site: same-origin` or `none`; otherwise 403. Update the origin tests.
- **Acceptance:** `Origin: https://evil.workers.dev` → 403; `Origin: https://lurk-ui-polish-523d-statentransit.statentransit.workers.dev` → 200; a same-origin fetch from the app (no Origin header on GET) still works.
- **Verify:** vitest; `curl` against the preview (with and without headers); the Playwright e2e still passes.
- **Effort:** S

### P6-04: Rate limiting that holds
- **Files:** `src/security/rate-limit.ts`, `wrangler.jsonc`, `src/routes/*`.
- **Change:** the Cache API counter is read-modify-write, so concurrent requests can exceed the limit and each colo counts separately. Use the Workers Rate Limiting binding (`ratelimit` in wrangler config) for `/api/trip/plan`, `/api/geocode*`, and a looser one for the other `/api/*`; keep the Cache-based limiter as the local-dev fallback. Add `Retry-After`. (Needs a wrangler config change and a deploy: the human deploys, Codex doesn't run `wrangler deploy`.)
- **Acceptance:** a burst of 40 plan requests in 5 s from one IP gets 429s after the configured limit; normal use never does.
- **Verify:** vitest for the limiter wrapper with a fake binding; manual burst script documented in the PR.
- **Effort:** M

### P6-05: Security headers
- **Files:** `src/index.ts` (or a Hono middleware), `client/index.html`.
- **Change:** add on HTML and API responses: `Strict-Transport-Security: max-age=31536000`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self), camera=(), microphone=()`, and a CSP: `default-src 'self'; img-src 'self' data: https://server.arcgisonline.com; style-src 'self' 'unsafe-inline'` (Leaflet needs inline styles); `connect-src 'self'; script-src 'self'; frame-ancestors 'none'`. Verify the Esri tile hosts you actually use in `client/lib/leaflet-basemap.ts` and list them.
- **Acceptance:** headers present on `/` and `/api/health`; the map still renders tiles; no CSP violations in the console.
- **Verify:** Playwright console listener asserts zero `Content-Security-Policy` errors on `/`, `/plan`, `/map`.
- **Effort:** M

### P6-06: Caching and payload size
- **Files:** `src/routes/network-routes.ts`, `src/index.ts`, `vite.config.ts`.
- **Change:** `/api/network/map` is about 180 KB (committed `gtfs-network-map.json`) and is cached `public, max-age=3600`. Add an `ETag` (build hash) with `stale-while-revalidate=86400`; make sure it is compressed (`content-encoding: br`/`gzip`; check what Cloudflare does for the Worker response and set it explicitly if not). Reduce the payload: quantize coordinates to 5 decimals, simplify shapes (Douglas-Peucker about 5 m) in `scripts/gtfs-build.mjs`, and drop unused fields. Target ≤ 90 KB raw, ≤ 30 KB gzip. Hashed Vite assets get `Cache-Control: public, max-age=31536000, immutable`; `index.html` gets `no-cache`.
- **Acceptance:** `/api/network/map` transfer under 40 KB gzip; a repeat load is a 304 or a cache hit; lines look identical at zoom 12–14 (screenshot diff by eye).
- **Verify:** Playwright `response.body()` sizes; a unit test that the build output is deterministic.
- **Effort:** M

### P6-07: Client bundle and fonts
- **Files:** `client/fonts.css`, `client/index.html`, `vite.config.ts`.
- **Change:** Inter is already in (`@fontsource/inter` 400/600/700 latin); confirm `font-display: swap` and add `<link rel="preload" as="font" type="font/woff2" crossorigin>` for the 600 weight only. `rg -i "nunito|arial"` must return nothing in `client/`. Lazy-load Leaflet on `/` as well (the strip map), and keep Leaflet CSS inlined once. Report bundle sizes in the PR (`vite build` output); fail CI if the main chunk exceeds 120 KB gzip (simple script).
- **Acceptance:** no fonts other than Inter are requested (check the network panel); LCP on `/` mobile under 2.5 s on the preview with the Lighthouse mobile preset.
- **Verify:** Playwright asserts that all font requests are Inter; Lighthouse run output attached.
- **Effort:** M

### P6-08: Vehicle and stop caching headers
- **Files:** `src/routes/api.ts`, `src/routes/network-routes.ts`.
- **Change:** `/api/vehicles` and `/stops/*/monitoring` use the Cache API for about 15–25 s (already do for monitoring); set `Cache-Control: public, max-age=15` on `/api/vehicles` so the browser doesn't re-fetch on quick tab switches; include `asOf` in every payload (already) and make the client display "Updated 15s ago" from it.
- **Acceptance:** two requests within 10 s result in one MTA upstream call (assert with a counter in a vitest fake).
- **Verify:** vitest.
- **Effort:** S

---

## Phase 7: Tests, CI, tooling

### P7-01: Fix the e2e gaps found in this audit
- **Files:** `test/e2e/*.spec.ts`, `playwright.config.ts`.
- **Change:** add specs: `plan-fields.spec.ts` (P1-01/02), `plan-result.spec.ts` (P1-06), `plan-desktop.spec.ts` (P1-07), `map-initial.spec.ts` (P3-01), `map-stop-sheet.spec.ts` (P3-03/04), `states.spec.ts` (denied, error, offline, 404), `a11y.spec.ts` (P1-09). Add a second Playwright project at 1280×800. At least one run per spec must be non-mocked (real vite preview + fixture-mode Worker), the way the earlier `/map` regression was caught.
- **Acceptance:** `npm run test:e2e` runs both projects; each spec fails if its fix is reverted (check by reverting locally once).
- **Verify:** CI green.
- **Effort:** L

### P7-02: Visual regression screenshots in CI
- **Files:** `playwright.config.ts`, `test/e2e/visual.spec.ts`.
- **Change:** `toHaveScreenshot` for `/plan` (empty and with results), `/`, `/map` (with `fixtures`), at mobile and desktop, with `maxDiffPixelRatio: 0.02`; snapshots committed; animations disabled; tile requests stubbed to a flat color so the shots are deterministic.
- **Acceptance:** CI passes on a clean checkout; an intentional 1 px padding change fails.
- **Verify:** run twice in CI and locally.
- **Effort:** M

### P7-03: CI hardening
- **Files:** `.github/workflows/ci.yml`.
- **Change:** run `npx playwright install chromium --with-deps` before the build step (cache it); upload Playwright traces/screenshots as an artifact on failure; add a `concurrency` group so old runs cancel; add `npm audit --omit=dev --audit-level=high` as a non-blocking step; keep `permissions: contents: read`. Add the bundle-size check from P6-07.
- **Acceptance:** failing e2e leaves downloadable traces; a second push cancels the first run.
- **Verify:** push a deliberately failing test on a throwaway branch, confirm the artifact, then delete the branch.
- **Effort:** S

### P7-04: Post-deploy smoke script
- **Files:** new `scripts/smoke.mjs`, README section.
- **Change:** `node scripts/smoke.mjs <baseUrl>` with Origin header = base host: asserts 200 and shape for `/api/health`, `/api/network/map` (lines > 20), `/api/vehicles` (`routes` array), `/api/trip/plan` for the Flatiron → College of Staten Island pair, `/api/geocode?q=Flatiron`; asserts `/favicon.ico` is an image and `/robots.txt` is text; prints a pass/fail table. Exit non-zero on failure.
- **Acceptance:** runs against preview and prod in under 10 s.
- **Verify:** run it against the preview and attach the output to the PR.
- **Effort:** S

### P7-05: Unit tests for the helpers touched here
- **Files:** `test/*.test.ts`.
- **Change:** `plan-labels`, `mta-label` (small words, abbreviations, empty), `trip-suggestions` (dedupe), `format` (minutes, "Now"), `mergeArrivals` dedupe, walk cap, `nextServiceAt`, origin guard, rate-limit wrapper, batch monitoring partial failure.
- **Acceptance:** each task above lands with its tests; coverage for these files isn't below the current level.
- **Verify:** `npm test`.
- **Effort:** M (spread across the tasks)

---

## Phase 8: Accessibility and polish sweep (after phases 1–5)

### P8-01: Focus ring and keyboard order
- **Files:** `client/styles/ui.css`, `client/styles.css`.
- **Change:** every interactive element gets `outline: 2px solid var(--c-accent); outline-offset: 2px`, and a white ring on the header (spec section 5). Add a "Skip to main content" link (target `#main` already exists). The `SearchField` focus state is one 2px accent border on the wrapper via `:focus-within` (the nested-border bug is fixed on `c4e3d43`; keep a visual test for it).
- **Acceptance:** Tab through `/`, `/plan`, `/map` shows a visible ring on each stop; no keyboard trap on the map.
- **Verify:** screenshots after pressing Tab; axe.
- **Effort:** S

### P8-02: Screen reader labels
- **Files:** `ArrivalRow.tsx`, `StopCard.tsx`, `ResultCard.tsx`, `MapCard.tsx`.
- **Change:** minutes carry `aria-label` such as "SIM33C to Mariners Harbor, 27 minutes, live"; the arrivals list is `role="list"` and doesn't announce each refresh; a polite live region only on the "Now" transition; the Sheet toggle is a disclosure button with `aria-expanded` (map lines sheet); the map has a keyboard-reachable list of stops/buses (a visually hidden `<ul>` of buttons linked to markers).
- **Acceptance:** VoiceOver/NVDA-style check by reading the accessibility tree with Playwright `page.accessibility.snapshot()` (assert labels present).
- **Verify:** snapshot assertions.
- **Effort:** M

### P8-03: Reduced motion
- **Files:** `client/components/NetworkMap.tsx`, `client/styles/*.css`.
- **Change:** `prefers-reduced-motion: reduce` disables marker tweening (markers jump) and sheet transitions; otherwise 1 s linear tween (spec).
- **Acceptance:** with `reducedMotion: 'reduce'` in the Playwright context, no CSS transition longer than 0 s on markers/sheet.
- **Verify:** e2e computed-style check.
- **Effort:** S

### P8-04: 44px tap-target sweep
- **Files:** all of `client/styles/*.css`.
- **Change:** a Playwright test visits `/`, `/plan` (with results), `/map` (sheet open, card open), `/route/SIM33C`, `/stop/203608` at 390 px and asserts every visible `button, a, [role=button], [role=option], input` has `boundingBox` height ≥ 44 and width ≥ 44 (visible 14px dots keep a 44px hit area through padding or an invisible `::after`). Fix whatever fails. The audit saw 40px header pills; the spec says 44.
- **Acceptance:** the sweep is green with a documented allow-list (none expected).
- **Verify:** the new test.
- **Effort:** M

### P8-05: Contrast
- **Files:** `client/styles/*.css`.
- **Change:** no `--c-live` text; no muted text under 13px/600 on `--c-map-water`; confirm link and chip contrast ≥ 4.5:1 using the existing `test/e2e/link-contrast.ts` helper and extend it to the plan card footer and map card.
- **Acceptance:** helper reports ≥ 4.5:1 everywhere checked.
- **Verify:** e2e.
- **Effort:** S

### P8-06: Text zoom and long strings
- **Files:** `client/styles/*.css`.
- **Change:** at 200% text zoom (Playwright `deviceScaleFactor` is not enough: set `html { font-size: 200% }` in a test) nothing overlaps or gets clipped on `/plan` and `/`; long destination names wrap to 2 lines in ResultCard steps and ellipsize to 1 line in rows and suggestions; no horizontal scroll at 320 px (extend `mobile-overflow.spec.ts` to `/plan` results and `/map`).
- **Acceptance:** tests green at 320 and 360 px.
- **Verify:** e2e + screenshots.
- **Effort:** S

---

## Phase 9: Decisions needed from Jake (do not start these until answered)

| ID | Question | Default Codex should assume if not answered | Blocks |
|---|---|---|---|
| D1 | Merge PR #31 now? (He said merge first, but Codex doesn't merge. He needs to write "merge".) | Don't merge. Work on a branch off `lurk/ui-polish-523d`. | P0-01 |
| D2 | Map line colors: spec = every line accent-blue at 30%, the selected line solid; current = per-route palette (27 colors). | Keep the palette; reduce weight + add white casing (P3-02, second option). | P3-02 |
| D3 | Arrivals: hide or collapse stops with no buses, and merge twin stops ("Pk"/"Park")? (He said keep the cards.) | Don't change which cards show. Only fix typos and layout bugs. | P4-03 |
| D4 | Plan "no route" copy: add one muted line "Next SIM on this trip: 5:55 AM." when the reason is "service not running now"? Spec says one line + button. | Ship server fields only; no UI line. | P2-02 (UI part) |
| D5 | Home empty state: what does "Show nearest" do? Proposal: it jumps to the nearest SIM stop (any distance) with its walk time, and a ferry hint at St George. | Keep "Plan a trip" as a styled secondary button; no new behavior. | P4-02 (button) |
| D6 | Ferry/walk radius: at St George the origin radius is 0.5 mi and nothing is nearby. Allow 0.75 mi when nothing is found, or leave? | Leave at 0.5 mi. | P2-04 |
| D7 | New favicon/OG art: approve "white ST on MTA blue rounded square"? | Use exactly that; show a preview image before merging. | P6-01 |
| D8 | "Saint George" style: "St George" (MTA style, no period) or "St. George" (current config)? | "St George". | P1-04 |
| D9 | Plan page before anything is typed is empty (blank surface). Add "Recent trips" (localStorage, last 3) and nearby-stop chips? New feature, not in Figma. | Don't add. | optional follow-up |
| D10 | Mobile Plan: keep the map below the cards (current), or hide it behind a "Show map" button? | Keep it below the cards, 280 px tall. | P1-07 |

---

## Suggested PR order

1. P1-01, P1-02, P1-03 (one PR: the field bugs) and P1-04, P1-05 (labels + suggestions)
2. P1-06 + P1-08 (result card, states) → preview screenshots to Jake
3. P1-07 (desktop plan) → preview screenshots to Jake
4. P4-01, P3-04 (the "min min" + duplicate rows fix, shared formatter)
5. P3-01, P3-03, P3-05 (map initial view, markers, bus load) → preview to Jake
6. P2-01, P2-03, P2-05, then P2-02 (server part)
7. P4-04, P4-02, P4-05, P4-07, P4-08
8. P6-01 … P6-08 (platform; P6-01 art needs approval)
9. P5-*, P8-*, P7-* (tests land inside each PR; the rest as a final sweep)
10. P4-06 (desktop Arrivals) and P3-06 (map panel) → preview to Jake

## Definition of done (every PR)

- Lint, typecheck, unit and e2e green in CI.
- Mobile 390×844 and desktop 1280×800 screenshots from the preview, attached.
- Acceptance criteria listed in the PR body, each with a checkmark and how it was verified.
- PR head SHA and preview URL posted. **Not merged.**
