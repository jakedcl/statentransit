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
| `npm test` | SIRI parser tests against fixtures |
| `npm run lint` | ESLint |

## Routes

- `/` — home (default stops + route shortcuts)
- `/stop/:id` — any stop, e.g. `/stop/200535`
- `/route/:id` — live vehicles, e.g. `/route/SIM3C`

Defaults live in `config/favorites.ts`, not in server logic.