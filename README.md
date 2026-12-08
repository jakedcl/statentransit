# Staten Transit

Phone-friendly NYC bus arrivals on Cloudflare Workers. v1 targets Jake’s SIM commute stops; the `/api` layer accepts any MTA stop or route.

## Local development

```bash
npm ci
cp .dev.vars.example .dev.vars   # optional; leave key empty for fixture mode
npm run dev
```

Open the URL `wrangler dev` prints (usually `http://localhost:8787`).

**Without an API key**, the Worker serves recorded JSON from `test/fixtures/` (same files used in unit tests).

**With a key**, add to `.dev.vars`:

```bash
MTA_BUSTIME_API_KEY=your-key-here
```

Never commit `.dev.vars`.

## Deploy (manual)

`wrangler.jsonc` runs `npm run build:client` before `wrangler deploy` / `wrangler preview`, so the static UI is always fresh.

```bash
wrangler secret put MTA_BUSTIME_API_KEY
npx wrangler deploy
```

## Scripts

| Command | Purpose |
|--------|---------|
| `npm run dev` | Build client + `wrangler dev` |
| `npm run build` | Production client build + `wrangler types` |
| `npm run typecheck` | Worker + client TypeScript |
| `npm test` | Unit tests (SIRI, GTFS, planner, map, security) |
| `npm run gtfs:build` | Download [Staten Island GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip) and regenerate `src/data/gtfs-schedule.json` and `src/data/gtfs-network-map.json` (all SIM routes) |
| `npm run lint` | ESLint |

### Refreshing static schedules

SIM express schedules come from MTA’s Staten Island static GTFS (`gtfs_si.zip`). They are **not** fetched at runtime.

When MTA publishes a new feed (or you change `config/favorites.ts` routes):

```bash
npm run gtfs:build
git add src/data/gtfs-schedule.json
```

The Worker bundles the committed JSON (no KV/R2). Optional `?at=<ISO8601>` on `/api/routes/status` is useful for tests.

## Pages

- `/` — home (default stops + route shortcuts, direction toggle, Near me)
- `/plan` — trip planner (SIM express, origin/destination search)
- `/map` — network map (route lines, stops, live vehicles)
- `/stop/:id` — any stop, e.g. `/stop/200535`
- `/route/:id` — live vehicles and stop list, e.g. `/route/SIM3C`

Defaults live in `config/favorites.ts`, not in server logic. Routes in scope are set by `config/scope.ts` (currently the `SIM` prefix).

Home has a **To the city / From the city** toggle (defaults by time of day, remembered in `localStorage`) and a **Near me** button (geolocation on tap only; no location is stored).

## API

All under `/api`; the browser never sees the MTA key.

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | Status and whether fixture mode is on |
| `GET /routes/status?direction=to_city\|from_city` | Schedule window per GTFS direction (`?at=<ISO8601>` for tests) |
| `GET /routes/nearby?lat=&lon=&direction=` | Nearest stop per running route |
| `GET /routes/:routeRef/layout` | Stop layout for a route |
| `GET /routes/:routeRef/vehicles` | Live vehicles on a route |
| `GET /stops/nearby?lat=&lon=` | Nearby stops |
| `GET /stops/:stopId` | Stop info |
| `GET /stops/:stopId/monitoring` | Live arrivals at a stop |
| `GET /stops/monitoring` | Batched arrivals for several stops |
| `GET /vehicles` | Network-wide live vehicles |
| `GET /alerts` | Service alerts |
| `GET /gtfs/geo` | Stop coordinates + per-route stop lists (cached) |
| `GET /network/map`, `GET /network/lines` | Network map stops and line geometry |
| `GET /geocode`, `GET /geocode/stops` | Address and stop search |
| `GET /trip/plan` | Trip planner |
| `GET /agencies/:agencyId/routes` | Routes for an agency |

Requests are origin-checked and rate-limited (`src/security/`).

## Testing

- `npm test` — Vitest unit tests (fixtures in `test/fixtures/`)
- `npm run test:e2e` — Playwright specs in `test/e2e/`
