# SimBus multimodal expansion master plan

Expand [SimBus](https://simbus.app) from MTA Staten Island express buses to the ferry and rail options Staten Island riders use to reach Manhattan, Brooklyn, and New Jersey—without breaking the Workers Free budget or the bus-first experience.

**Status:** Phase 0–2 backends merged (agency registry, SI Ferry, NYC Ferry, `/api/agencies`, per-agency cache/rate buckets). PATH schedule backend is on main with `path` still `enabled: false`. Phase 1 UI enables `nyc-dot-siferry` and ships the map layer, terminal cards, and nearby ferry row. NYC Ferry and PATH stay off until their UI packages.
**Repo:** `jakedcl/statentransit` (Worker `statentransit`).  
**Last validated:** 2026-12-30 (feed URLs curl-tested from Cloud Agent VM).

---

## 1. Goals and non-goals

### Goals

1. Show **Staten Island Ferry** departures (St. George ↔ Whitehall) on schedule—free, official NYC DOT GTFS, no realtime required for v1.
2. Add **NYC Ferry St. George** route with static schedule plus Connexionz **GTFS-RT** (vehicles, trip updates, alerts) where CPU and request budgets allow.
3. Lay groundwork for **PATH** and **NJ Transit** without committing to full coverage in the first release train.
4. Preserve today’s strengths: phone-first UI, static map payloads on the CDN (free), combined `/api/live/board` polling, failure isolation, and the “unofficial app” posture.

### Non-goals (initial phases)

- Full regional trip planner across all NJT lines or all NYC Ferry routes (only corridors that matter for SI ↔ NYC).
- Realtime for SI Ferry (no reliable public GTFS-RT today).
- Client-side direct fetch of third-party feeds (CORS and terms → **Worker proxy only**).
- Paid Cloudflare tier changes (design for **Workers Free**: 100k requests/day, **10 ms CPU/invocation**, 50 subrequests).

---

## 2. Current architecture (baseline)

### Static GTFS (MTA SIM only)

| Step | Location | Notes |
|------|----------|--------|
| Download | `scripts/gtfs-build.mjs` | `gtfs_si.zip` from S3 |
| Scope | `config/scope.ts`, `NETWORK_MAP_ROUTE_PREFIX = "SIM"` in `config/network-map.ts` | All product logic assumes SIM |
| Emit | `src/data/gtfs-schedule.json`, `gtfs-timetable.json`, `gtfs-network-map.json`, lines JSON | Committed artifacts |
| Client hashes | `scripts/emit-static-map-data.mjs` → `client/public/data/*`, `config/static-data-manifest.ts` | PR #183: static assets unlimited |
| Worker slim geo | `src/data/gtfs-geo-static.json` | `/api/stops/nearby` imports for CPU |
| CI refresh | `.github/workflows/gtfs-refresh.yml` + `scripts/gtfs-refresh.mjs` | Weekly MTA SIM only |

### Live data (MTA Bus Time SIRI)

| Piece | Location |
|-------|----------|
| Client | `client/lib/api.ts` → `fetchLiveBoard` → `GET /api/live/board` |
| Server | `src/routes/live-board-routes.ts`, `src/mta/client.ts`, `src/mta/parse-siri.ts` |
| Cache | `src/mta/cache.ts` (25s default TTL, SWR for vehicles) |
| Batch | `config/arrivals.ts` `STOP_MONITORING_BATCH_SIZE = 12` |
| Rate limit | `src/security/upstream-gate.ts` + `src/security/rate-limit.ts` (bucket `live/{agency.id}`; MTA SIM 180/min weighted) |
| Secret | `MTA_BUSTIME_API_KEY` |

### Visit / Free tier model

- Documented in `loadtest/visit-session-model.mjs`: ~**11** Worker `/api` calls per 5‑minute active visit after #183 (1 initial + 1 poll/30s).
- Target: **do not add a second full-rate poll loop** for ferries; extend board payload or add schedule-only client paths with **zero** extra upstream calls where possible.

### Frontend (map-first)

- Shell: `client/shell/AppShell.tsx`, `MapCanvas.tsx`, `scene.tsx`
- Layers: `client/views/LayersPanel.tsx`, `config/line-filter.ts` (SIM lines only)
- Nearby: `config/nearby-sim-stops.ts`, `useArrivalsFeed.ts`
- Planner: `config/trip-planner.ts`, `src/gtfs/trip-plan-service.ts`, `GET /api/trip/plan` — **direct SIM bus legs only**
- Ferry on map today: decorative OSM ferry line in `client/lib/basemap-style.ts` (`staten-island-ferry` layer), not schedule data
- Disclaimer: `client/views/HomeView.tsx`, `WelcomeView.tsx` — “Unofficial app. Not run by the MTA.”

---

## 3. Feed research (2026-12-30)

Tests used `curl` from the Cloud Agent VM. NYC.gov returned **403 without a browser User-Agent**; use `User-Agent: Mozilla/5.0` (or similar) in build scripts.

### Summary table

| Feed | URL | HTTP | Size | Format | Auth | CORS to browser | Refresh / cadence |
|------|-----|------|------|--------|------|-----------------|-------------------|
| **SI Ferry static** | `https://www.nyc.gov/html/dot/downloads/misc/siferry-gtfs.zip` | 200* | 9,609 B zip | GTFS zip | None | No `Access-Control-*` | `Last-Modified: 2026-01-15`; `feed_version: 18`; service through 2028-01-17 |
| **NYC Ferry static** | `https://nycferry.connexionz.net/rtt/public/resource/gtfs.zip` | 200 | 59,573 B | GTFS zip | None | No | `Last-Modified: 2026-12-26`; 7 routes; SG = St. George |
| **NYC Ferry static (alt)** | `https://nycferry.connexionz.net/rtt/public/utility/gtfs.aspx` | 302→200 | 59,573 B | Same zip | None | No | Redirects to zip |
| **NYC Ferry RT VP** | `https://nycferry.connexionz.net/rtt/public/utility/gtfsrealtime.aspx/vehicleposition` | 200 | ~1.0 KB | `application/x-protobuf` | None | No | Changes every poll; `Last-Modified` per response |
| **NYC Ferry RT TU** | `…/tripupdate` | 200 | ~1.5 KB | protobuf | None | No | Same |
| **NYC Ferry RT alerts** | `…/alert` | 200 | ~1.3 KB | protobuf | None | No | Same |
| **PATH static (official)** | `https://www.panynj.gov/content/dam/path/gtfs/PATH_GTFS.zip` | 200 | 360,175 B | GTFS zip | None | No | `Last-Modified: 2026-12-22`; agency PATH; 5 routes |
| **PATH mirror** | `http://data.trilliumtransit.com/gtfs/path-nj-us/path-nj-us.zip` | 200 | 1.2 MB | GTFS zip | None | No | Older Trillium packaging; prefer PANYNJ URL |
| **NJT bus GTFS** | Legacy public zip URLs on njtransit.com | **404** | — | — | — | — | **Use Developer Portal** |
| **NJT GTFS-BUS** | `POST https://pcsdata.njtransit.com/api/GTFSG2/getGTFS` | — | — | zip | Portal account + 24h token | N/A | Registration + approval |
| **NJT GTFS-RAIL** | `POST https://raildata.njtransit.com/api/GTFSRT/getGTFS` | — | — | zip | Portal account + token | N/A | Same; **getToken limited (~10/day)** per NJT docs |
| **NJT GTFS-RT** | `…/getVehiclePositions`, `getTripUpdates`, `getAlerts` | — | protobuf | Token | N/A | Documented on developer portal |

\*403 if `User-Agent` omitted.

### SI Ferry GTFS contents (inspection)

- **Agency:** `NYC DOT` (`agency_id` in feed).
- **Route:** one row `SIF` — Staten Island Ferry, `route_type` 4, color `FF8330`.
- **Stops:** `stgeorge`, `whitehall` (lat/lon match ferry terminals).
- **Schedule model (feed v18, inspected 2026-12-30):** `frequencies.txt` is present but empty. The zip has 416 explicit trips and matching `stop_times` (two terminals, ~25 min ride). Ingest stores those clock times; if a later zip adds frequency rows they are expanded into the same departure table.
- **Calendar:** weekday / weekend / holiday + `calendar_dates.txt` exceptions through 2028. Holiday times match the published weekend timetable. `threeboat` trips exist but are never activated by `calendar.txt` or `calendar_dates.txt`; some of those `stop_times` also repeat the origin as the alighting stop, so ingest repairs the destination from the other terminal.
- **Overnight:** every clock time is within 00:00–23:59, so after-midnight boats belong to the new America/New_York calendar day (Friday 23:30, then Saturday 00:00 weekend).
- **Published timetable:** [siferryschedule.shtml](https://www.nyc.gov/html/dot/html/ferrybus/siferryschedule.shtml). Independence Day is listed there, but July 4 2026/2027 fall on Saturday/Sunday, so the missing GTFS exception does not change those dates.
- **Fares:** `fare_attributes` present ($0).
- **GTFS-RT:** none identified; schedule-only is appropriate.
- **Contact:** `ferryaccessrequest@dot.nyc.gov` (feed_info).

### NYC Ferry notes

- **St. George route:** `route_short_name` `SG`, stop id `137` at 40.646, -74.074. Typical SG patterns run Pier 79 (`138`) ↔ Battery Park City/Vesey (`136`) ↔ St. George (`137`) ↔ Bay Ridge (`23`) ↔ Atlantic Ave/BBP Pier 6 (`11`) ↔ Wall St/Pier 11 (`87`). A few short trips start or end at St. George.
- **Scope choice:** the zip is ~60 KiB and St. George riders connect at Pier 11 / Atlantic / Bay Ridge, so ingest keeps **all 7 routes and 50 stops**, not SG alone. Rockaway East/West (`RES`/`RWS`) are `route_type` 3 shuttles in the same feed.
- **Schedule model:** explicit `stop_times` (no `frequencies.txt`). Feed window inspected 2026-12-30: `20261226`–`20271231`. Weekday St. George has 43 boardings; weekend 28. Last stop of each trip is omitted from departures.
- **License / terms:** [ferry.nyc/developer-tools](https://www.ferry.nyc/developer-tools/) — non-exclusive, non-transferable, revocable; NYC Ferry retains all rights. UI/Privacy copy should cite NYC Ferry / Connexionz and link the terms. HTTPS endpoints work; prefer them over the `http://` URLs.
- **Protobuf:** payloads ~1–1.5 KB. A tiny in-repo decoder (`src/ferry/gtfs-rt-decode.ts`) is enough; do not add `gtfs-realtime-bindings`. Always cache **decoded JSON** at the edge.

### PATH / NJT notes

- PATH official zip is suitable for **build-time ingest**; no GTFS-RT in official bundle (schedule-first). Inspected 2026-12-30: 13 stations, 5 routes, no `shapes.txt`, overnight clocks to 25:10, holiday calendars through 2027-03-26. Weekday WTC→Newark 7:54/7:59/8:04 AM and WTC→Hoboken 7:53 AM match the published weekday timetable (effective 2026-10-13).
- NJT requires **Wrangler secrets** for portal credentials and a **scheduled refresh job** (GitHub Action or Cron Trigger) — not per-request token minting on the Worker.

---

## 4. Multi-agency data model

Introduce a single registry; all new IDs are **namespaced** so MTA numeric stop IDs and ferry string IDs never collide.

### Proposed `config/agencies.ts`

```ts
export type TransitMode = "bus" | "ferry" | "rail";

export type AgencyDef = {
  id: string;           // stable slug, e.g. "mta-nyct-sim", "nyc-dot-siferry", "nyc-ferry", "path", "njt-rail"
  shortName: string;    // UI: "SIM", "SI Ferry", "NYC Ferry", "PATH", "NJT"
  mode: TransitMode;
  feedStaticUrl: string;
  feedRt?: { vehiclePositions?: string; tripUpdates?: string; alerts?: string };
  lineRefPrefix: string; // SIRI LineRef prefix or whole ref (e.g. "MTA NYCT_", "SIF", "NYC_FERRY_")
  routeShortPrefix: string; // GTFS short_name filter (e.g. "SIM", "SIF", "SG" for NYC Ferry St. George)
  stopIdPrefix: string;  // e.g. "mta:", "sif:", "nycf:", "path:" (includes trailing colon)
  siriAgencyRef?: string; // OperatorRef for vehicle monitoring (MTA SIM: "MTA NYCT")
  attribution: string;  // data-source credit, e.g. "MTA Bus Time"
  defaultFareNote?: string; // "Free", "$4.00", etc.
  liveRateLimitPerMinute: number; // per-IP live upstream budget; bucket is live/{id}
  enabled: boolean;     // feature flags per phase
};
```

**Implementation note (Phase 0):** `config/agencies.ts` is the single registry. MTA SIM stop ids stay **bare numerics** in existing APIs; ferry/rail use `prefix:local` via `src/gtfs/agency-types.ts`. `config/scope.ts` and `config/network-map.ts` read `routeShortPrefix` / `siriAgencyRef` from the default agency — not duplicated literals.

**Implementation note (MM-02 / MM-03):** `GET /api/agencies` lists **enabled** agencies only, with public fields `id`, `name` (from `shortName`), `mode`, `attribution`, and `fareNote`. Feed URLs stay off the response. The client does **not** fetch this on each visit. Cache API keys live in `src/upstream/cache-keys.ts` under `/agency/{agency.id}/…`, including SI Ferry schedule departures. Live rate-limit buckets are `live/{agency.id}` with the per-agency `liveRateLimitPerMinute` from the registry (MTA SIM remains 180/min). `gateMtaLiveTraffic` is a thin wrapper around `gateAgencyLiveTraffic` so existing MTA routes keep the same call shape.

### ID rules

| Agency | Stop example | Route ref example |
|--------|--------------|-------------------|
| MTA SIM (today) | `200535` / monitoring `MTA_200535` | `SIM3C` / `MTA NYCT_SIM3C` |
| SI Ferry | `sif:stgeorge` | `SIF` |
| NYC Ferry | `nycf:137` | `SG` (scoped under agency) |
| PATH | `path:place_WTC` (GTFS station; `path:WTC` and platform ids alias to it) | `RED` / `GRE` / `BLU` / `YEL` / `ATW` |

API responses should include `agencyId` and `mode` on arrivals, vehicles, and board sections so the client does not infer mode from string shape.

### Schedule bundle shape

Evolve `src/gtfs/schedule-data.ts` `GtfsScheduleBundle` into a **map of agencies** or a tagged union:

- `scheduleByAgency[agencyId]` with the same inner shape used today for SIM.
- Shared helpers: `getStop(agencyId, stopId)`, `nextDepartures(agencyId, stopId, at)`.

Keep **backward compatibility**: default agency remains MTA SIM; existing JSON fields can be wrapped in v2 with a migration script.

---

## 5. Data ingestion strategy

### Principles

1. **Build-time static** for all GTFS zips (SIM pattern: commit compact JSON, refresh on CI).
2. **No GTFS download on the hot request path** (CPU + latency).
3. **Realtime only in Worker**, with Cache API + short TTL; optional **Cron Trigger** worker to pre-warm RT feeds.
4. **Separate refresh workflows** per agency so PATH failure does not block SIM.

### Per-mode plan

#### MTA SIM (unchanged)

- `npm run gtfs:build` / `gtfs-refresh.yml` as today.

#### SI Ferry (Phase 1)

| Item | Approach |
|------|----------|
| Fetch | `scripts/gtfs-fetch-siferry.mjs` — curl zip with a browser User-Agent, unzip nested `siferry-gtfs_*/` tables |
| Parse | Shared `scripts/gtfs-csv.mjs` (BOM-safe). Expand `frequencies.txt` when it has rows; otherwise use `stop_times` |
| Emit | `src/data/agencies/nyc-dot-siferry-schedule.json` — terminals, shapes, calendars, calendar_dates, per-service departure lists |
| Shapes | `shapes.txt` polylines St. George–Whitehall, nested under the ferry agency in static geo |
| Refresh | Separate `.github/workflows/ferry-refresh.yml` weekly (Tuesday) + `workflow_dispatch`; opens a PR, does not auto-merge |
| Runtime | **No upstream** calls; `nextSiferryDepartures` reads the committed JSON |

#### NYC Ferry (Phase 2)

| Item | Approach |
|------|----------|
| Static | `scripts/gtfs-fetch-nycferry.mjs` → `src/data/agencies/nyc-ferry-schedule.json`. Full feed (all routes/stops). Shared `nextScheduleDepartures` engine with SI Ferry. |
| RT | `src/ferry/nyc-ferry-rt.ts`: fetch protobuf → tiny decoder → Cache API JSON, 25s TTL, 300s stale-while-revalidate/error. One upstream fetch per feed per colo per TTL. |
| CPU | Local workerd (`wrangler dev`) on 2026-12-30, median of 20×50: decode TU+VP+alerts **0.62 ms**; cache-hit JSON parse **0.06 ms**; St. George schedule+decode+merge miss **1.16 ms**. All under the 10 ms Free limit. Cron/KV pre-decode is unnecessary. Decoder bundle is 4.5 KiB minified / 1.6 KiB gzip. |
| Cache TTL | TU / VP / alerts 25s under `/agency/nyc-ferry/rt/{kind}`. Departures responses 25s when live, keyed under `/agency/nyc-ferry/schedule/departures`. Live misses use the `live/nyc-ferry` bucket. |
| Combine | **Do not extend `/api/live/board` in the backend PR.** Live countdowns merge into `GET /api/schedule/departures?stopId=nycf:137`. `/api/live/board` stays bus-only so the visit model does not grow. The UI PR can call the schedule endpoint when a ferry card is shown. |

#### PATH (Phase 3)

| Item | Approach |
|------|----------|
| Static | `scripts/gtfs-fetch-path.mjs` downloads official PANYNJ `PATH_GTFS.zip` with a browser User-Agent and writes `src/data/agencies/path-schedule.json`. Ingest keeps **all 13 stations** (not only WTC/33rd/Hoboken/JSQ) so a later Jersey City region can reuse the same bundle. Platforms collapse to `place_*` stations; short codes (`WTC`, `NWK`, `HOB`, `JSQ`, `33S`) and platform ids resolve to those stations. |
| Compact JSON | The feed has ~7.1k trips and ~46k `stop_times`. The bundle stores 10 station patterns plus per-trip second offsets (and skip indexes for overnight 9 St / 23 St closures). Runtime expands once per isolate into the shared `nextScheduleDepartures` table. |
| Headsigns | GTFS `trip_headsign` is the route name (`Newark - World Trade Center`). Rider headsigns are the destination terminal: World Trade Center, 33rd Street, Newark, Hoboken, Journal Square. `/api/schedule/departures` filters by `direction` (station id) and `headsign`. |
| Calendar | Date-bounded weekday / Saturday / Sunday services plus holiday extras (Christmas split across two service ids, New Year’s Day, MLK, Presidents Day). Overnight clocks run past 24:00 (up to 25:10); the shared engine looks back one service day after midnight. |
| RT | Official zip has no GTFS-RT. Schedule-only. |
| Geography | No `shapes.txt`. Static geo nests PATH stations and station-to-station route lines under `agencies.path`. |
| Refresh | Tuesday `.github/workflows/ferry-refresh.yml` PATH job; PRs only, no auto-merge. |
| Scope | Agency remains `enabled: false`. No UI in the backend PR. Do not subset stations for SimBus; JC reuse needs the full PATH map. |

#### NJ Transit (Phase 3, optional)

| Item | Approach |
|------|----------|
| Static | GitHub Action with secrets `NJT_GTFS_USER` / `NJT_GTFS_PASSWORD` → download bus + rail zips → filter SI-accessible routes (e.g. 440 bus, North Jersey Coast rail to Newark) |
| RT | Portal APIs with token cached in Worker secret store, refreshed once per day off hot path |
| Legal | Registration acceptance + rate limits (40k req/day data); document in Privacy |

### Normalization pipeline (new scripts)

```
scripts/multimodal/
  fetch-feed.mjs          # generic download + etag
  build-agency-schedule.mjs
  validate-multimodal.mjs # extend gtfs-refresh-lib patterns
```

Extend `scripts/gtfs-refresh-lib.mjs` `GTFS_DATA_FILES` or add `MULTIMODAL_DATA_FILES` for CI gating.

---

## 6. Backend changes

### New / extended endpoints

| Endpoint | Phase | Purpose |
|----------|-------|---------|
| `GET /api/schedule/departures?agency=&stopId=` | 1–2 | Next ferry departures. SI Ferry is schedule-only. NYC Ferry merges GTFS-RT when `at` is omitted (`status`: `live` or `scheduled`). |
| Nearby ferry terminals | 1 | Client geofence in `config/multimodal-hubs.ts` (0.4 mi). No `/api/terminals/nearby`. |
| `GET /api/live/board` | 2 | Unchanged in the NYC Ferry backend PR (bus-only). |
| `GET /api/alerts` (extend) | 2 | Union MTA bus + NYC Ferry alerts with `agencyId`. Current SIM UI filters by line, so ferry rows stay hidden until the UI PR. |
| `GET /api/agencies` | MM-02 | List enabled agencies (`id`, `name`, `mode`, `attribution`, `fareNote`); HTTP-cached; no client visit fetch |
| `GET /api/trip/plan` (extend) | 2+ | Multimodal legs: walk → bus → ferry → walk |

### Caching and rate limits

- Cache keys live in `src/upstream/cache-keys.ts`, prefixed with `/agency/{agency.id}/` from the registry. SI Ferry schedule keys use `nyc-dot-siferry`. Next-N is clock-dependent, so the edge TTL is 60 seconds (minute-bucketed), not hours.
- Live rate-limit buckets are `live/{agency.id}` (not a shared `mta-live` / hardcoded `ferry-live` name). Limits come from `AgencyDef.liveRateLimitPerMinute` (MTA SIM 180/min; ferry/rail default 60/min).
- `gateAgencyLiveTraffic(c, agencyId, cost)` is the shared gate; `gateMtaLiveTraffic` delegates to the default agency so MTA routes stay unchanged.
- Later ferry handlers must catch **per-feed** failure and return `{ ferries: null, error: "upstream" }` without failing the bus payload.

### GTFS-RT decoding

- Tiny in-repo decoder (`src/ferry/gtfs-rt-decode.ts`); no `gtfs-realtime-bindings`.
- Store **parsed JSON** in Cache API (`https://statentransit.internal/agency/nyc-ferry/rt/{tripupdate,vehicleposition,alert}`).
- Cache hits skip decode.

### Config / env

| Secret / var | Use |
|--------------|-----|
| `MTA_BUSTIME_API_KEY` | unchanged |
| `NJT_GTFS_USER` / `NJT_GTFS_PASSWORD` | Phase 3 CI + optional RT |
| `MULTIMODAL_FLAGS` or per-agency in `config/agencies.ts` | Staged rollout |

### Files (new / major touch)

- `config/agencies.ts`, `config/multimodal-hubs.ts`
- `src/gtfs/multimodal-schedule.ts`
- `src/ferry/siferry-schedule.ts`, `src/ferry/nyc-ferry-rt.ts`
- `src/routes/ferry-routes.ts`, `src/routes/schedule-routes.ts`
- Extend `src/routes/api.ts`, `live-board-routes.ts`, `trip-plan-routes.ts`

---

## 7. Frontend integration

### Map layers

- Layers panel toggle **Show SI Ferry** (Phase 1). NYC Ferry / PATH toggles wait for later phases.
- MapLibre sources in `client/lib/ferry-layers.ts`: SIF polyline from hashed geo `agencies.nyc-dot-siferry.lines.SIF`, styled as a dashed boat route in the feed orange (`#FF8330`).
- Terminal circle markers at St. George and Whitehall. While the ferry layer is on, the decorative OSM `staten-island-ferry` stroke is hidden so the crossing is not drawn twice.
- Embed (`?embed=1`) stays buses only.

### Nearby logic

- At St. George / Whitehall (0.4 mi): compact ferry row with the next 2–3 boats, alongside bus stops.
- `config/multimodal-hubs.ts` holds terminal coordinates and the geofence. No `/api/terminals/nearby`.
- One `GET /api/schedule/departures` per terminal, cached in memory for 10 minutes. Not tied to the bus live-board poll. Ferry errors never block bus arrivals.

### Stop / terminal cards

- `/stop/sif:stgeorge` and `/stop/sif:whitehall` reuse stop-card typography. Next 6 boats each way, labelled **Scheduled · Free**, with a 25 min crossing note.
- No live ferry tracking in Phase 1.

### Trip planner

- Phase 1: if one end is St. George and the other is Whitehall or Lower Manhattan, show a short hint that the free ferry is another option. SIM planning is unchanged.
- Phase 2: **2–3 leg plans**: walk → SIM → walk → SI Ferry; rankings by total time + transfer penalty.
- Do not claim subway one-seat rides; link to nearest subway station as walking destination after Whitehall.

### Direction bar

- `MapFilterBar.tsx` SI ↔ Manhattan semantics applies to buses; add subtle ferry icon when ferry layer on and user at hub.

### SimBus Lite (`?embed=1`)

- Default **buses only** in embed; ferry optional via `?modes=bus,ferry` query param (document in embed showcase e2e).

### Existing ferry landmark

- Replace the OSM ferry stroke with the GTFS SIF line while the ferry layer is on; restore the OSM stroke when the layer is off.

---

## 8. Schema and config changes (checklist)

| File | Change |
|------|--------|
| `config/agencies.ts` | Agency registry (`attribution`, `liveRateLimitPerMinute`, public listing helpers) |
| `config/scope.ts` | Generalize to per-agency route scope or deprecate single `SIM` prefix |
| `config/network-map.ts` | Multi-prefix map routes; ferry poll intervals |
| `config/static-data-manifest.ts` | Add `ferryShapes`, `ferrySchedule` hashed URLs |
| `config/arrivals.ts` | Ferry batch sizes, labels |
| `config/trip-planner.ts` | Multimodal candidate type |
| `config/multimodal-hubs.ts` | **New** — St. George, Whitehall, WTC |
| `config/map-filter-ui.ts` | Mode toggles copy |
| `config/route-palette.ts` | `SIF`, `SG` colors |
| `config/favorites.ts` | Optional Jake defaults for ferry terminals (not server hardcoding) |
| `src/gtfs/schedule-data.ts` | Multi-agency bundle types |
| `src/data/gtfs-geo-static.json` | Include ferry terminal points for geo index |
| `scripts/gtfs-refresh-lib.mjs` | Validation for new artifacts |
| `.github/workflows/gtfs-refresh.yml` | SI Ferry (+ later NYC Ferry) steps |
| `client/lib/api.ts` | Types for ferry board sections |
| `client/lib/types.ts` | `agencyId`, `mode` on arrivals |
| `client/views/HomeView.tsx`, `PrivacyView.tsx`, `casestudy-data.ts` | Disclaimer + data sources |

---

## 9. Phasing

### Phase 0 — Multi-agency foundation (no user-visible change)

**Scope:** Registry, ID namespacing, types, feature flags, refactor scope helpers, tests. (`GET /api/agencies` shipped with MM-02.)

**Acceptance criteria**

- All existing tests pass; zero UI change.
- Internal API can address `agencyId=mta-nyct-sim` explicitly.
- Documentation in this file reflected in code comments / types only.

**Risks:** Wide refactor touching `scope.ts` and route refs — keep SIM defaults.

**Size:** ~15–25 files, medium.

---

### Phase 1 — Staten Island Ferry (schedule-only)

**Scope:** Ingest SI Ferry GTFS, static departures API, terminal cards at hubs, map line + layer toggle, home sheet ferry row at St. George / Whitehall.

**Acceptance criteria**

- St. George shows next **6** SI Ferry departures (both directions) from static schedule without live API key.
- Map shows SIF line; layer can hide ferries.
- Terminal taps use the same camera controller as stop taps: the camera stays put unless the terminal is hidden under the sheet, and closing restores the previous camera.
- `/api/live/board` unchanged for bus-only clients.
- Nearby ferry uses one cached schedule request, not a second poll loop.
- Home disclaimer: “Unofficial app. Not run by the MTA or NYC DOT.” Privacy lists NYC DOT ferry schedule as a source.

**Risks:** NYC.gov 403 without User-Agent in CI — fix in fetch script. Frequency-based GTFS → verify departure times match DOT published schedule (spot-check holidays).

**Size:** ~20–35 files, medium-large.

---

### Phase 2 — NYC Ferry St. George + GTFS-RT

**Scope:** Backend first (this package): full-feed static ingest, RT decode + cache, merge into `/api/schedule/departures`, alerts union, isolation. UI later: live labels on terminal card, map layer, planner hint.

**Acceptance criteria**

- `GET /api/schedule/departures?stopId=nycf:137` returns live countdown when a matching trip update exists; otherwise `status: "scheduled"`.
- No new per-visit client poll in the backend PR. `/api/live/board` stays bus-only.
- MTA bus data and SI Ferry still load when NYC Ferry upstream fails (isolation test).
- CPU: decode + merge miss and cache hit both under 10 ms on the Free plan (measured locally in workerd).

**Risks:** Connexionz outage; terms compliance — attribution in Privacy on the UI PR.

**Size:** backend ~25–40 files; UI follows.

---

### Phase 3 — PATH / NJ Transit (optional)

**Scope:** PATH schedule backend first (full station set, shared engine, `/api/schedule/departures`, static geo, weekly refresh). UI later. NJT portal-based static for selected routes; no commitment to full NJT bus mesh.

**Acceptance criteria**

- `GET /api/schedule/departures?stopId=path:place_WTC` returns scheduled trains with destination/headsign filters.
- PATH stays disabled in `/api/agencies` until the UI package.
- NJT credentials only in CI + Worker secrets, never client.
- Registration and daily token limits respected.

**Risks:** NJT token mint limits; legal; scope creep.

**Size:** Large; split PATH and NJT into separate work packages.

---

## 10. Testing and rollout

### Unit tests

- SI Ferry GTFS parser fixtures in `test/fixtures/siferry/` (recorded zip snippet).
- NYC Ferry RT protobuf fixtures (binary checked in small).
- Departure calculator: weekday vs weekend vs holiday exception.
- ID namespacing: no collision between `200535` and `stgeorge`.

### Integration / E2E

- Extend `test/e2e/network-map-live.spec.ts` for ferry layer toggle.
- Hub scenario: mock geolocation at St. George — ferry row visible (`test/e2e/helpers/`).
- `loadtest/visit-session-model.mjs` — update expected `/api` counts when board extends.

### Fixture mode

- `src/mta/fixtures.ts` pattern: `src/ferry/fixtures.ts` for RT JSON when no network.

### Feature flags

- `config/agencies.ts` `enabled` flags; preview deploys can enable ferry without production.
- Optional Wrangler var `MULTIMODAL_PHASE=1` read in `src/index.ts` for gradual enable.

### Monitoring

- Log upstream failures per agency (existing observability).
- Health: extend `GET /api/health` with `agencies: { siferry: { ok, builtAt }, nycferry: { ok, rtLastFetch } }`.

### Copy / legal

- Update `client/views/PrivacyView.tsx` — NYC DOT, NYC Ferry / Connexionz, future PATH/NJT.
- Update `client/views/casestudy-data.ts` / case study narrative — multimodal scope, still unofficial.
- Home disclaimer: “Not run by the MTA” → “Not affiliated with the MTA, NYC Ferry, or NYC DOT” (exact wording for Jake review).

### Rollout

1. Merge Phase 0 behind flags.
2. Enable SI Ferry in production via config.
3. NYC Ferry RT after loadtest on Free tier.
4. Announce on simbus.app / welcome page when stable.

---

## 11. Handoff — work packages

Each package is independently mergeable when dependencies are satisfied. **Parallel** packages touch disjoint paths; **sequential** ones share files.

| ID | Title | Depends | Parallel? | Files (primary) | Acceptance (short) |
|----|-------|---------|-----------|-----------------|---------------------|
| **MM-00** | Agency registry + types | — | — | `config/agencies.ts`, `src/gtfs/agency-types.ts`, `test/agencies.test.ts` | Registry drives feature flags; tests pass |
| **MM-01** | Scope refactor (SIM as default agency) | MM-00 | — | `config/scope.ts`, grep-driven call sites | No behavior change |
| **MM-02** | `GET /api/agencies` | MM-00 | ✓ with MM-03 | `src/routes/agency-routes.ts`, `api.ts`, `config/agencies.ts` | JSON list of enabled agencies (`id`, `name`, `mode`, `attribution`, `fareNote`); cached; no new client visit request |
| **MM-03** | Cache keys + upstream gate split | MM-00 | ✓ with MM-02 | `src/security/upstream-gate.ts`, `src/upstream/cache-keys.ts` | Cache keys and live buckets keyed by `agency.id`; ferry traffic cannot throttle MTA |
| **MM-10** | SI Ferry fetch + build script | MM-00 | ✓ after MM-00 | `scripts/gtfs-fetch-siferry.mjs`, `src/data/agencies/` | Committed JSON from zip (explicit stop_times; frequencies expanded if present) |
| **MM-11** | SI Ferry departure engine | MM-10 | — | `src/ferry/siferry-schedule.ts`, tests | Next departures match fixture; overnight uses the next calendar day |
| **MM-12** | `GET /api/schedule/departures` | MM-11 | ✓ with MM-13 | `src/routes/schedule-routes.ts` | API returns SIF times for `sif:stgeorge` / `sif:whitehall` |
| **MM-13** | Ferry geo + manifest | MM-10 | ✓ with MM-12 | `emit-static-map-data.mjs`, `gtfs-geo-static.json` | Terminals and SIF line under `agencies.nyc-dot-siferry`; bus `stops` unchanged |
| **MM-14** | Map ferry layer + polyline | MM-13 | — | `client/lib/ferry-layers.ts`, `MapCanvas.tsx` | Toggle shows SIF line |
| **MM-15** | Home + terminal UI (SI Ferry) | MM-12, MM-14 | — | `HomeView.tsx`, hub geofence hook | St. George shows departures |
| **MM-16** | CI refresh SI Ferry | MM-10 | ✓ | `.github/workflows/ferry-refresh.yml` | Weekly PR on zip change; separate from the Monday SIM refresh |
| **MM-20** | NYC Ferry static ingest | MM-00 | After Phase 1 | `scripts/gtfs-fetch-nycferry.mjs` | SG + connecting routes in JSON |
| **MM-21** | GTFS-RT decode + cache | MM-20 | — | `src/ferry/nyc-ferry-rt.ts`, `gtfs-rt-decode.ts` | Fixture protobuf → JSON; keys under `/agency/nyc-ferry/`; live gate `live/nyc-ferry` |
| **MM-22** | Merge RT into schedule departures | MM-21 | — | `schedule-routes.ts`, `nyc-ferry-merge.ts` | Live/scheduled flag; live board unchanged |
| **MM-23** | NYC Ferry alerts union | MM-21 | ✓ with MM-22 | `alerts-routes.ts` | Agency-tagged alerts |
| **MM-24** | Terminal live labels | MM-22 | ✓ with MM-23 | Stop card components | Live vs scheduled |
| **MM-25** | Planner ferry hints | MM-12 | — | `config/multimodal-hubs.ts`, `PlanView.tsx` | Phase 1 client hint when one end is St. George and the other is Whitehall or Lower Manhattan; SIM itinerary unchanged |
| **MM-30** | PATH static ingest + schedule API | MM-12 | Phase 3 | `scripts/gtfs-fetch-path.mjs`, `src/path/*`, `path-schedule.json` | WTC departures via shared engine; agency stays disabled |
| **MM-31** | NJT portal fetch (CI) | MM-00 | ✓ with MM-30 | GitHub secrets, workflow | Zips in artifacts |
| **MM-40** | Privacy + case study + disclaimer | MM-15 or MM-24 | ✓ | `PrivacyView.tsx`, `casestudy-data.ts`, `HomeView.tsx` | Sources listed |
| **MM-41** | E2E + visit model update | MM-15 / MM-22 | — | `test/e2e/*`, `visit-session-model.mjs` | CI green |

### Suggested agent briefs (paste-ready)

**MM-10 — SI Ferry build**

> In `statentransit`, add `scripts/gtfs-fetch-siferry.mjs` that downloads `https://www.nyc.gov/html/dot/downloads/misc/siferry-gtfs.zip` with a browser User-Agent, parses nested folder CSVs, and writes `src/data/agencies/nyc-dot-siferry-schedule.json` with terminals, shapes, calendars, and departure lists from `stop_times` (expand `frequencies.txt` only when it has rows). Add vitest coverage with `test/fixtures/siferry/`. Wire into `npm run gtfs:build` via `gtfs:build:ferries`. Do not change UI.

**MM-15 — St. George hub UI**

> Using `GET /api/schedule/departures?agency=nyc-dot-siferry&stopId=stgeorge`, show a ferry section on the home sheet when the user is within 0.4 mi of St. George or Whitehall (new `config/multimodal-hubs.ts`). Reuse existing card typography; label “Scheduled · Free”. Ferry failures must not block bus arrivals. Add Playwright coverage with geolocation mock.

**MM-22 — Combined live board**

> Extend `GET /api/live/board` to accept optional ferry terminal IDs and merge NYC Ferry GTFS-RT trip updates from `src/ferry/nyc-ferry-rt.ts` with existing MTA payloads. Preserve backward-compatible JSON for bus-only clients. Use `src/upstream/cache-keys.ts` and `gateAgencyLiveTraffic(c, "nyc-ferry", cost)` so ferry cache/rate-limit stay on `agency.id`. Prove failure isolation with a test that throws on ferry fetch but returns buses.

### Dependency graph (ASCII)

```
MM-00 ─┬─ MM-01
       ├─ MM-02 ─┐
       ├─ MM-03 ─┼─ MM-21 ─ MM-22 ─ MM-24
       └─ MM-10 ─ MM-11 ─ MM-12 ─ MM-15
                └─ MM-13 ─ MM-14 ─┘
                     └─ MM-16
MM-20 ────────────────────┘
Phase 3: MM-30, MM-31
MM-40, MM-41 after UI/API packages
```

**Parallel lanes after MM-00:** MM-02 + MM-03 + MM-10; then MM-12 + MM-13; MM-20 can start after Phase 1 merge.

---

## 12. Open questions for Jake

1. NYC Ferry scope: backend ingest keeps the full Connexionz feed (all 7 routes / 50 stops). UI can still default to SG.
2. Planner depth for Phase 2: hints only vs ranked multimodal itineraries?
3. Disclaimer wording and whether to list NYC Ferry logo/colors in UI (brand guidelines).
4. NJ Transit: worth portal registration for v1, or defer until PATH is shipped?
5. Paid Workers tier if RT decode cannot meet 10 ms — local workerd measurement stayed under 10 ms, so Cron/KV is not required.

---

## Appendix: Request budget sketch (post Phase 2)

| Visit activity | Worker `/api` calls |
|----------------|---------------------|
| Today (5 min active) | ~11 |
| + Ferry RT merged into `/api/schedule/departures` | 0 extra polls until the UI shows a ferry card |
| + Separate ferry poll (avoid) | +10 → **do not ship** without tier upgrade |

Keep `/api/live/board` bus-only in the backend PR. Ferry geometry stays on static assets. The UI PR should add at most one schedule request when a ferry card is visible, not a second 30s poll loop.