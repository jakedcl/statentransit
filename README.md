# SimBus

Live at https://simbus.app. The repo, Worker and saved-settings keys keep the original name, `statentransit`.

Phone-friendly Staten Island transit on Cloudflare Workers. The map still starts with SIM express buses. It also shows the Staten Island Ferry and NYC Ferry. The `/api` layer accepts any MTA stop or route, plus namespaced ferry landings.

SimBus is unofficial. It is not run by the MTA, NYC DOT, or NYC Ferry. Live SIM arrivals come from MTA Bus Time. Staten Island Ferry times are the NYC DOT published schedule — there is no public live boat feed, so those cards say Scheduled. NYC Ferry times come from NYC Ferry / Connexionz: live when a trip update is present, otherwise the scheduled time. NYC Ferry data is used under the [developer terms](https://www.ferry.nyc/developer-tools/).

## Architecture

```mermaid
flowchart TB
  subgraph Browser["Browser · Preact"]
    UI["Phone or desktop"] --> Shell["AppShell · sheet or sidebar"]
    Shell --> Home["Nearby stops"]
    Shell --> Map["MapLibre map"]
    Shell --> Find["Find and plan"]
    Home --> Client["client/lib/api.ts"]
    Map --> Client
    Find --> Client
  end
  Map --> Tiles["OpenFreeMap / Esri tiles"]
  Client <-->|"HTTPS /api/* · JSON"| API
  subgraph Edge["Cloudflare Worker"]
    API["Hono · src/routes/api.ts"] --> Geo["Stop catalog"]
    API --> Live["Arrivals and vehicles"]
    API --> Search["Address search"]
    Live <--> Cache["Cache API · vehicle memory cache"]
    Geo --> Data["Bundled GTFS artifacts"]
    Live --> Data
    API --> Geometry["Network geometry"]
    Geometry --> Data
  end
  Feed["MTA static GTFS"] -->|build time| Data
  FerryFeed["SI Ferry + NYC Ferry GTFS"] -->|build time| Data
  Live <-->|"SIRI · Worker key"| Bus["MTA Bus Time"]
  Live <-->|"GTFS-RT · cached"| NycFerry["NYC Ferry / Connexionz"]
  Search --> Providers["GeoSearch + OpenStreetMap place list"]
```

### From a nearby stop to its next bus

1. [HomeView](client/views/HomeView.tsx) reads [useArrivalsFeed](client/hooks/useArrivalsFeed.ts). The hook gets the stop catalog from [`/api/gtfs/geo`](src/routes/misc-routes.ts). The browser matches the rider's location and direction to boarding stops using [shared nearby rules](config/nearby-sim-stops.ts). The default radius is 0.75 miles.
2. [The API client](client/lib/api.ts) sends up to 12 stop IDs per `GET /api/stops/monitoring?ids=…`. [Hono](src/routes/api.ts) dispatches the batch to [stop-routes.ts](src/routes/stop-routes.ts). The Worker checks traffic limits and looks up each stop in the Cache API.
3. On a miss, the Worker fetches Bus Time, parses SIRI and [merges arrivals with the timetable](src/mta/stop-arrivals-merge.ts). Without a key it reads a fixture. The response maps each stop ID to arrivals and alerts, or null for an unavailable stop.
4. [The display pipeline](client/lib/nearby-feed-display.ts) filters arrivals by direction and line, groups them at the closest eligible stop per route and sorts the cards. [StopCard](client/components/StopCard.tsx) renders the result in the same shell as the map.

[MapCanvas](client/shell/MapCanvas.tsx) loads network geometry separately and polls `/api/vehicles` for the network and `/api/routes/:routeRef/vehicles` for an open route. Ferry lines and landings come from the same static geo file as the bus map. Nearby ferry rows and landing cards call `GET /api/schedule/departures`. NYC Ferry boat dots poll `GET /api/ferry/vehicles` while that layer is on. Only the Worker talks to Bus Time and Connexionz. The browser requests basemap tiles directly from the map providers.

`/api/live/board` stays bus-only. A ferry outage does not take down SIM arrivals.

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
wrangler secret put INQUIRY_TO_EMAIL                       # inbox for the feedback form (must be a verified Cloudflare destination)
wrangler d1 migrations apply simbus-feedback --remote       # only when migrations/ changes
npx wrangler deploy
```

## Error reports

Browser and Worker errors on the live site go to Sentry. Both load it only when needed, and [config/error-reporting.ts](config/error-reporting.ts) strips locations, searches and emails first. Nothing is sent from local runs, tests or previews.

`SENTRY_AUTH_TOKEN` is an optional Workers Builds build secret. With it, each deploy uploads browser source maps to Sentry and removes them from the public build. `/?e2e_throw=1` on the live site sends a test error.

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

SIM express schedules come from MTA’s Staten Island static GTFS (`gtfs_si.zip`). Staten Island Ferry and NYC Ferry schedules are committed the same way (`npm run gtfs:build:ferries`). They are **not** fetched at runtime. NYC Ferry live positions, trip updates, and alerts are fetched by the Worker and cached.

When MTA publishes a new feed (or you change `config/favorites.ts` routes):

```bash
npm run gtfs:build
git add src/data/gtfs-schedule.json
```

The Worker bundles the committed JSON (no KV/R2). Optional `?at=<ISO8601>` on `/api/routes/status` is useful for tests.

## Screens

One full-screen map (MapLibre, OpenFreeMap) with a card on top: a bottom sheet on phones (peek / half / full, opens at half), a 400px left sidebar on desktop. Tapping a stop, bus or line on the map changes the card and URL; the map never reloads.

- `/` — Where to?, saved stops, arrivals near you (direction from your location). Within 0.4 mi of a ferry landing, Nearby also shows the next boats
- `/stop/sif:stgeorge`, `/stop/sif:whitehall` — Staten Island Ferry terminal cards (scheduled, free)
- `/stop/nycf:137` — NYC Ferry landing card (live or scheduled). Other `nycf:` landings use the same card
- `/ferry/:id` — a live NYC Ferry boat
- `/?embed=1` — **SimBus Lite** for portfolio iframes: the real desktop UI (400px sidebar + map) scaled uniformly to fit the frame; Downtown Manhattan nearby stop cards, full-color SIM network map with live buses, no search/filters/controls. Framing allowed for `jakedcl.com` and `*.vercel.app` via CSP `frame-ancestors`.
- `/plan` — trip planner (SIM express, origin/destination search); the trip is drawn on the map
- `/stop/:id` — any stop, e.g. `/stop/200535` (`?stops=a,b` for merged stops)
- `/route/:id` — live buses and stop list, e.g. `/route/SIM3C` (`?bus=<id>` highlights one bus; its "I’m on this bus" button adds `&ride=1&off=<stopId>`, which counts down to the rider’s stop)
- `/feedback` — feedback form, emailed to the owner
- `/map` — redirects to `/`; the layers button on the map toggles line highlight and buses

Defaults live in `config/favorites.ts`, not in server logic. Routes in scope are set by `config/scope.ts` (currently the `SIM` prefix).

Home infers direction from your location. It can request geolocation on first use and saves your chosen location in [browser storage](client/lib/user-location.ts). **Locate** requests a fresh position.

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
| `GET /stops/:stopId/monitoring` | Live arrivals at a stop (`?buses=all`: every live bus headed there, no cap or timetable rows) |
| `GET /stops/monitoring` | Batched arrivals for several stops |
| `GET /vehicles` | Network-wide live vehicles |
| `GET /alerts` | Service alerts (SIM, plus NYC Ferry when that feed is up) |
| `GET /schedule/departures?stopId=` | Next ferry boats at `sif:` or `nycf:` landings |
| `GET /ferry/vehicles?agency=nyc-ferry` | Live NYC Ferry boat positions |
| `GET /agencies` | Enabled agencies and attribution |
| `GET /gtfs/geo` | Stop coordinates + per-route stop lists (cached) |
| `GET /network/map`, `GET /network/lines` | Network map stops and line geometry |
| `GET /geocode`, `GET /geocode/stops` | Address and stop search |
| `POST /feedback` | Emails the feedback form (JSON only, same site only) |
| `GET /agencies/:agencyId/routes` | Routes for an agency |

Requests are origin-checked and rate-limited (`src/security/`).

## Testing

- `npm test` — Vitest unit tests (fixtures in `test/fixtures/`)
- `npm run test:e2e` — Playwright specs in `test/e2e/`
