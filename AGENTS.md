# SimBus (repo and Worker: `statentransit`)

Phone-friendly NYC bus arrivals on Cloudflare Workers. The browser only talks to this Worker’s `/api/*` routes; the MTA Bus Time key lives in `MTA_BUSTIME_API_KEY` (Wrangler secret / `.dev.vars`).

## Commands

- `npm ci` then `npm run dev` — fixture mode without a key (uses `test/fixtures/`)
- `npm run lint` / `npm run typecheck` / `npm test` / `npm run build`
- `npm run gtfs:build` — refresh committed GTFS + map artifacts from MTA `gtfs_si.zip` (schedule, timetable, shapes, lines), ferry GTFS, and PATH GTFS
- `npm run gtfs:build:ferries` — refresh SI Ferry and NYC Ferry schedule JSON under `src/data/agencies/`
- `npm run gtfs:build:path` — refresh `src/data/agencies/path-schedule.json` from the official PANYNJ GTFS zip
- `npm run gtfs:refresh` — same pipeline with strict upstream fetch and safety validation (CI uses this)
- Deploy (human): set `wrangler secret put MTA_BUSTIME_API_KEY`, then `npm run build && wrangler deploy`

## Layout

- `src/` — Worker (Hono), MTA client, SIRI parsing, Cache API
- `client/` — Preact UI (static assets → `dist/client`)
- `config/favorites.ts` — Jake’s default stop/route favorites (not server hardcoding)
- `test/fixtures/` — Recorded MTA JSON for tests and fixture mode

## Rules

- No secrets in git, logs, or client bundles.
- Generic API: any stop ID or route LineRef; commute defaults only in `config/favorites.ts`.
- Squash-merge. Do not merge unless Jake says so.