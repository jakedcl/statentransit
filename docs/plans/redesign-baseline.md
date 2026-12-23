# Staten Transit baseline

I checked main at `6360a2079a50d832f3437ba1e55de0b593398a60` on December 23, 2026. The measurements below distinguish production traffic from local browser tests.

## Where a request goes

| Layer | Code and responsibility |
| --- | --- |
| Browser | `client/App.tsx` routes into `client/shell/AppShell.tsx`. The map stays mounted while `BottomSheet.tsx` hosts the current view on a phone or in a desktop sidebar. |
| Find and plan | `client/views/HomeView.tsx` and `client/hooks/useArrivalsFeed.ts` match position to the GTFS catalog locally, then request arrivals by stop ID. `client/views/PlanView.tsx` calls the geocoder and planner through `client/lib/api.ts`. |
| Map | `client/shell/MapCanvas.tsx` coordinates MapLibre, line geometry and selected-route vehicles. `client/lib/map-viewport.ts` measures available space. The basemap comes from an external tile provider. |
| Worker | `src/index.ts` mounts `src/routes/api.ts`. The nearby screen uses `misc-routes.ts` for the catalog and `stop-routes.ts` for batched monitoring. The network and route feeds have separate handlers in `network-routes.ts` and `route-routes.ts`. |
| Data | `src/gtfs/` reads generated schedules, timetables and map artifacts in `src/data/`. `config/scope.ts` sets route scope and `config/favorites.ts` supplies defaults. `src/mta/client.ts` calls Bus Time. `src/mta/parse-siri.ts` and `stop-arrivals-merge.ts` turn responses into boardable arrivals with schedule fallback. |
| Cache | `src/mta/cache.ts` uses the Worker Cache API. `src/mta/network-vehicles-memory.ts` adds one snapshot per isolate. |

## Decisions to share

| Decision | What differs today | Proposed owner |
| --- | --- | --- |
| Route identity and color | `config/route-marker-label.ts` strips the agency prefix. `AlertBanner` and `AlertChip` repeat substring matching, so SIM1 can match SIM10. `client/lib/route-pill-style.ts` and `route-line-display.ts` each turn palette entries into idle colors. | Normalize display names and references once in config. Use a common client route presentation module backed by `config/route-palette.ts` for pills, lines, markers and route headings. |
| Vehicle identity | `client/shell/scene.tsx` uses an ID or coordinates. `RouteStopsList` and `VehicleList` use different fallback keys. `client/lib/route-timeline.ts` deduplicates with stop arrival rules while the Worker uses vehicle identity. | Share vehicle keys and matching through `config/arrival-identity.ts`. Preserve existing vehicle links and keep stop arrival times out of bus matching. |
| Arrival text | `client/lib/format.ts`, `arrival-list-display.ts` and `ArrivalTime.tsx` repeat the rules for Now, missing values and spoken units. | Keep clock, day and minute formatting in `client/lib/format.ts`. Leave grouping and markup to callers. |
| Nearby stops | The browser and `src/routes/nearby-routes.ts` already use `config/nearby-sim-stops.ts`. Candidate selection and assigning one display stop per route are separate steps. | Keep the shared search and `config/nearby-display-dedupe.ts`. Avoid a second nearest-stop implementation in Home. |
| Sheet gestures | Home opts into half-height scroll only for favorites with location off. The shared drag helper independently treats an upward half-height drag as a resize. | Have Home opt into `useSheetScrollAtHalf` and put the decision in `client/shell/sheet-drag-logic.ts`. |

## Production observations

Four GET requests to `https://statentransit.dcldev.com/api/vehicles` returned HTTP 200 and the same 194 vehicles. Times are curl total wall time from one client, including the network.

| X-Cache | Seconds |
| --- | ---: |
| MISS | 15.507 |
| HIT-MEM | 0.205 |
| HIT-MEM | 0.227 |
| STALE-MEM after a 33-second pause | 13.219 |

The stale request returned the earlier body after waiting. Both cache layers look for a global `waitUntil` and await refresh if absent. The handler never passes its Worker execution context. The shared cache also checks in-flight work before looking for a stale copy.

I did not encounter an empty live feed. In `src/mta/network-vehicles.ts`, an empty operator result can produce `degraded` or `operator_failed` inside HTTP 200. Both cache layers accept it. A shorter TTL still replaces the previous good response. Test that failure path with a controlled upstream and keep the original snapshot expiry.

## Browser observations

Chromium at 375×812 and 1280×800 used the committed map geometry, a recorded production vehicle response and controlled stops and arrivals. The ten-stop phone list had 2,067 px of content in 321 px with hidden overflow. A Chromium touch flick from y=745 to 585 opened the full sheet and left scrollTop at zero.

* On SIM30, only one of eight markers was clear of the phone overlays and viewport edges. Desktop also placed markers behind the right control column. A marker count alone misses both failures.
* A long alert rendered as “Buses are runni…” because `client/lib/alert-label.ts` takes the first 15 characters. The detail sheet retains the summary.
* Two next-day times after a live arrival fit desktop but ran into the phone card padding. Check longer combinations on both sizes. No detached arrival text appeared between the sampled cards.
* The zoom and app controls already use `MapControlButton`. The attribution button belongs to the tile provider. Leave ordinary labels at the map edge alone.
