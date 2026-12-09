# Map-first UX: master plan

Goal: one screen. A full-screen map that never unmounts, plus a card on top (bottom sheet on mobile,
left sidebar on desktop). Everything tappable (stop, bus, line, place) changes the card and moves the
map. Mobile is the priority; desktop is the same thing with a 400px sidebar.

## Decisions (defaults; Jake can override)
- Card opens at **half** height (map on top, nearest stop's buses below).
- Top nav (Arrivals / Plan / Map) goes away. Floating bar over the map: brand, layers button, locate button.
- URLs stay deep-linkable and are the source of truth: `/`, `/stop/:id`, `/route/:id` (optional `?bus=`),
  `/plan?...`. `/map` redirects to `/`. Selecting something on the map navigates; navigating moves the map.
- No visual redesign of existing cards. Reuse tokens, StopCard, RouteAtStop, VehicleList, ResultCard, etc.
- Saved stops: star on the stop view, "Saved" row on the home view. localStorage only.

## Architecture
```
client/shell/
  AppShell.tsx      full-bleed MapCanvas + SheetHost + FloatingBar. Replaces the page <Switch> in App.tsx.
  MapCanvas.tsx     the ONE MapLibre instance (from NetworkMap.tsx + NetworkMapPage.tsx logic). Always mounted.
  scene.tsx         Scene store (context): { selectedRoute, selectedStopKey, selectedBusId, trip, focus, layersOpen }.
                    Views set it via useScene(); clear on unmount. MapCanvas only reads it.
  Sheet host        BottomSheet.tsx: snaps peek / half / full, drag + button, desktop = static sidebar.
client/views/       HomeView, StopView, RouteView, PlanView, LayersPanel (one per route).
```
- Map picks (stop dot, bus, line) call `navigate(...)`; they never open their own popups.
- Stop clusters (merged stops) -> `/stop/:firstId?stops=a,b`; StopView lists all given ids.
- Trip overlay (walk, ride, stops, live bus) moves from TripPlanMap into MapCanvas as extra layers fed by `scene.trip`.
- Map camera uses `padding` so targets are never hidden behind the sheet (bottom padding = sheet height on mobile,
  left padding = 400 on desktop).
- Sheet height is a CSS variable `--sheet-h` so the floating bar and locate button can sit above it.
- Back arrow in the card header whenever the path is not `/` (history back, fallback to `/`).

## Phases
**P0 Foundation (1 agent, then merge).** Shell, MapCanvas, scene store, BottomSheet, route table. Existing page
components render inside the sheet unchanged so the app works end to end. Old pages still exist.

**P1 Views (4 agents in parallel, each on its own branch off P0, disjoint files).**
1. Home + saved: `views/HomeView.tsx`, `lib/saved-stops.ts`, `components/SaveStopButton.tsx`, "Saved" row,
   location-off state, peek/half content. Removes ArrivalsMapStrip usage.
2. Stop + route: `views/StopView.tsx` (3 buses, alerts, star), `views/RouteView.tsx` (vehicles, stop list,
   alerts), bus tap -> `/route/:id?bus=`. Owns StopCard, RouteAtStop, VehicleList, RouteStopsList.
3. Plan: `views/PlanView.tsx` (From/To, results; full when typing, half after choosing), trip overlay layers in
   MapCanvas via `shell/trip-overlay.ts`. Owns TripPlannerPage logic, ResultCard, SearchField.
4. Layers + map polish: `views/LayersPanel.tsx` (line toggles + legend as a card view/popover), floating bar,
   locate button, camera padding, `/map` redirect, desktop sidebar layout, safe-area insets.

**P2 Integration (me).** Merge branches, resolve conflicts, delete dead code (NetworkMapPage, TripPlannerPage,
StopPage, RoutePage, Home, ArrivalsMapStrip, RouteMap, TripPlanMap, Header nav), rewrite e2e to the new flow,
README + project map update, mobile 390 and desktop 1280 screenshots, bundle check, draft PR. No merge until Jake says.

## Rules for every agent
- Work in your own git worktree on a branch off the integration branch; commit locally. Never push. Never touch
  `.dev.vars`, secrets, or print keys. Never commit `pw.tmp.config.ts` or `worker-configuration.d.ts`
  (run `git checkout worker-configuration.d.ts` after `npm run typecheck`).
- Only edit files you own (listed above). Need a change elsewhere? Say so in your report instead.
- Run only targeted checks: `npm run typecheck`, `npx eslint <your files>`, `npx vitest run <relevant>`, and the
  Playwright specs you touched. Local Playwright needs a temp config with
  `launchOptions.executablePath = "/opt/pw-browsers/chromium"`; WebKit specs always fail locally.
- Keep it light: no new dependencies, no new network calls on first load, keep the main chunk about the same.
- Mobile first: check at 390x844, then 1280x800.
- Report back in under 150 words: what changed, what's left, anything another package must do.

## Definition of done
Everything reachable from one screen; no page reloads between views; back button works; deep links work;
location-off works; offline banner works; typecheck, lint, unit and e2e green; CI green on the PR.
