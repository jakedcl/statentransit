# SimBus (repo and Worker: `statentransit`)

Phone-friendly Staten Island buses and ferries on Cloudflare Workers. The browser only talks to this Worker’s `/api/*` routes; the MTA Bus Time key lives in `MTA_BUSTIME_API_KEY` (Wrangler secret / `.dev.vars`). NYC Ferry live data is fetched by the Worker from Connexionz and cached.

## Commands

- `npm ci` then `npm run dev` — fixture mode without a key (uses `test/fixtures/`)
- `npm run lint` / `npm run typecheck` / `npm test` / `npm run build`
- `npm run gtfs:build` — refresh committed GTFS + map artifacts from MTA `gtfs_si.zip` (schedule, timetable, shapes, lines) and ferry GTFS
- `npm run gtfs:build:ferries` — refresh SI Ferry and NYC Ferry schedule JSON under `src/data/agencies/`
- `npm run gtfs:refresh` — same pipeline with strict upstream fetch and safety validation (CI uses this)
- Deploy (human): set `wrangler secret put MTA_BUSTIME_API_KEY`, then `npm run build && wrangler deploy`

## Layout

- `src/` — Worker (Hono), MTA client, SIRI parsing, Cache API
- `client/` — Preact UI (static assets → `dist/client`)
- `config/favorites.ts` — Jake’s default stop/route favorites (not server hardcoding)
- `test/fixtures/` — Recorded MTA JSON for tests and fixture mode

## Things to know

- Browser page loads skip the Worker (`not_found_handling: single-page-application`), so security headers belong in the generated `_headers`.
- Workers Free: 100k requests a day, 10 ms CPU, 50 fetch and cache calls per request.
- Only call a time live when a live feed says so. Bus stop IDs are bare numbers; ferry IDs are `sif:` and `nycf:`.
- Errors go to Sentry (`dcldev/statentransit`), from the live hosts only, and every event passes `scrubEvent` in `config/error-reporting.ts`. Riders’ locations are in URLs, so don’t add breadcrumbs, tracing or replay without scrubbing them and updating `/privacy`.
- One camera controller: opening a stop moves the map only when the stop is hidden; closing restores the view.
- `config/static-data-manifest.ts` is generated. Rebuild it after a rebase; never merge it by hand.
- A new page goes in `App.tsx`, `spa-routes.ts`, and `isClientPath`. SIM schedules can end days after a refresh; check `/api/health`.
- e2e runs `vite preview` with mocked APIs, so it does not exercise the Worker. PATH belongs to jctransit.
- `shared/planner/` is owned by SimBus; jctransit holds a pinned copy (`shared/planner.lock.json`).
- Only one open PR at a time may touch `MapCanvas.tsx`, `PlanView.tsx`, or `HomeView.tsx`.

## Rules

- No secrets in git, logs, or client bundles.
- Generic API: any stop ID or route LineRef; commute defaults only in `config/favorites.ts`.
- Squash-merge. Do not merge unless Jake says so.
