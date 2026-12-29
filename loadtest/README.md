# SimBus local load testing

All load runs stay on this machine. Nothing here hits `simbus.app`, branch previews, MTA, Nominatim, geosearch, or email.

## Safety

- **Do not** run `load:run` or k6 against production or any `*.workers.dev` URL.
- Upstream HTTP is stubbed via `UPSTREAM_MOCK_ORIGIN` → `loadtest/mock-upstream-server.mjs` (fixtures + configurable latency).
- Production checks are read-only (a few `curl -I` for cache headers), not load.

## Prerequisites

```bash
npm ci
npm run build:client   # wrangler dev serves dist/client
```

Optional: [k6](https://k6.io/) for longer user-session simulations.

## Quick upstream call model (no HTTP)

```bash
node loadtest/mta-call-model.mjs
```

Explains how shared Worker caching caps MTA calls vs concurrent users.

## Visit `/api` request model (Workers Free)

```bash
npm run load:visit-model
```

Estimates billable Worker `/api` requests for a **5‑minute foreground** session (map open) plus **20 minutes** in a background tab, before vs after static map/geo + combined live board + visibility-aware polling. Static assets are omitted (free on Workers).

## Full local pass (mock + wrangler dev + autocannon)

```bash
npm run load:run
```

This will:

1. Start the mock upstream on `127.0.0.1:8799` (override with `MOCK_UPSTREAM_PORT`).
2. Start `wrangler dev` on `127.0.0.1:8787` with a fake `MTA_BUSTIME_API_KEY` and `UPSTREAM_MOCK_ORIGIN`.
3. Ramp **10 → 40 → 80** concurrent connections per endpoint for **8s** each (override with `LOAD_CONNECTIONS` / `LOAD_DURATION_S`).

Results: `loadtest/results/local-latest.json`.

### Mock only

```bash
npm run load:mock
```

## k6 (optional)

With `wrangler dev` and the mock already running:

```bash
export UPSTREAM_MOCK_ORIGIN=http://127.0.0.1:8799
MTA_BUSTIME_API_KEY=loadtest-local-key npm run dev
# other terminal:
k6 run --vus 30 --duration 90s loadtest/k6/user-session.js
```

## Interpreting limits on Cloudflare

Local miniflare does **not** enforce paid-plan CPU/subrequest walls. Use [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [pricing](https://developers.cloudflare.com/workers/platform/pricing/) for edge capacity and cost — not these JSON files.

## CI

Load tests are **not** part of `npm test` or GitHub Actions.