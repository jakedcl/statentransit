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
| `npm test` | SIRI + GTFS schedule logic tests |
| `npm run gtfs:build` | Download [Staten Island GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip) and regenerate `src/data/gtfs-schedule.json` and `src/data/gtfs-network-map.json` (favorite SIM routes only) |
| `npm run lint` | ESLint |

### Refreshing static schedules

SIM express schedules come from MTA’s Staten Island static GTFS (`gtfs_si.zip`). They are **not** fetched at runtime.

When MTA publishes a new feed (or you change `config/favorites.ts` routes):

```bash
npm run gtfs:build
git add src/data/gtfs-schedule.json
```

The Worker bundles the committed JSON (no KV/R2). Optional `?at=<ISO8601>` on `/api/routes/status` is useful for tests.

## Routes

- `/` — home (default stops + route shortcuts)
- `/stop/:id` — any stop, e.g. `/stop/200535`
- `/route/:id` — live vehicles, e.g. `/route/SIM3C`

Defaults live in `config/favorites.ts`, not in server logic.

**API**

- `GET /api/routes/status?direction=to_city|from_city` — schedule window per GTFS direction
- `GET /api/routes/nearby?lat=&lon=&direction=` — nearest stop per **running** favorite route (no location stored)
- `GET /api/gtfs/geo` — stop coordinates + per-route stop lists (cached)

Home has a **To the city / From the city** toggle (defaults by time of day, remembered in `localStorage`) and a **Near me** button (geolocation on tap only).