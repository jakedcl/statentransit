import { ARRIVALS_NEAR_MILES } from "./arrivals.ts";
import { haversineMeters, METERS_PER_MILE } from "./geo.ts";
import { semanticDirectionForRouteGtfs } from "./route-travel-semantic.ts";
import { isInRouteScope, sortSimRouteShortNames } from "./scope.ts";
import { boardStopsSource, type StopRouteServiceSource } from "./stop-route-service.ts";

/**
 * "Downtown hub": a one-tap preset location for when nothing good is nearby. Most SIM
 * routes funnel through lower Manhattan toward the Hugh L. Carey Tunnel, so a rider can
 * take the subway there and catch whichever Staten Island-bound bus comes first.
 *
 * How the point is derived (`findDowntownHub`, run by `npm run gtfs:hub`, which
 * `npm run gtfs:build` also runs so the weekly GTFS refresh keeps it current):
 *   1. For each in-scope SIM route, collect its Staten Island-bound stops where riders can
 *      board (GTFS directions whose terminal is on Staten Island; `routeDirectionBoardStops`).
 *   2. Sweep a grid (`HUB_GRID_STEP_DEG`, about 20 m) over `LOWER_MANHATTAN_BOUNDS`.
 *   3. Score each point by how many distinct routes have one of those stops within the
 *      Nearby radius (`ARRIVALS_NEAR_MILES`), the same radius the Nearby list uses.
 *   4. Keep the best score; break ties by the shortest average walk to each covered
 *      route's closest stop, then by latitude/longitude so the result is deterministic.
 * The generated point lives in `downtown-hub.data.ts`; `test/downtown-hub.test.ts`
 * recomputes it from the committed GTFS data and fails if they drift apart.
 */

/** Lower Manhattan: the Battery up to about Canal St, Hudson River to the East River. */
export const LOWER_MANHATTAN_BOUNDS = {
  latMin: 40.698,
  latMax: 40.722,
  lonMin: -74.02,
  lonMax: -73.995,
} as const;

export const HUB_GRID_STEP_DEG = 0.0002;

export type DowntownHub = {
  lat: number;
  lon: number;
  /** Closest SI-bound boarding stop to the point (for a human-readable label). */
  nearStopId: string;
  nearStopName: string;
  /** Routes with a Staten Island-bound boarding stop within `radiusMiles`. */
  routes: string[];
  radiusMiles: number;
};

type HubSource = StopRouteServiceSource & {
  stops?: Record<string, { name: string; lat: number; lon: number }>;
};

type StopPoint = { id: string; name: string; lat: number; lon: number };

/** Staten Island-bound boarding stops per in-scope route. */
export function statenIslandBoundBoardStops(source: HubSource): Map<string, StopPoint[]> {
  const byRoute = boardStopsSource(source);
  const catalog = source.stops ?? {};
  const out = new Map<string, StopPoint[]>();
  for (const route of Object.keys(byRoute)) {
    if (!isInRouteScope(route)) continue;
    for (const [dir, ids] of Object.entries(byRoute[route] ?? {})) {
      const gtfsDir = dir === "1" ? 1 : 0;
      if (semanticDirectionForRouteGtfs(source, route, gtfsDir) !== 1) continue;
      for (const id of ids ?? []) {
        const stop = catalog[id];
        if (!stop) continue;
        const list = out.get(route) ?? [];
        list.push({ id, name: stop.name, lat: stop.lat, lon: stop.lon });
        out.set(route, list);
      }
    }
  }
  return out;
}

function round5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

export function findDowntownHub(
  source: HubSource,
  bounds: typeof LOWER_MANHATTAN_BOUNDS = LOWER_MANHATTAN_BOUNDS,
  step: number = HUB_GRID_STEP_DEG,
  radiusMiles: number = ARRIVALS_NEAR_MILES,
): DowntownHub | null {
  const radius = radiusMiles * METERS_PER_MILE;
  // Only stops that can ever be in range of the box matter (keeps the sweep fast).
  const pad = radius / 111_000 + 0.01;
  const routes = [...statenIslandBoundBoardStops(source)]
    .map(([route, stops]) => [
      route,
      stops.filter(
        (s) =>
          s.lat >= bounds.latMin - pad &&
          s.lat <= bounds.latMax + pad &&
          s.lon >= bounds.lonMin - pad * 1.4 &&
          s.lon <= bounds.lonMax + pad * 1.4,
      ),
    ] as const)
    .filter(([, stops]) => stops.length > 0);
  if (!routes.length) return null;

  let best: { lat: number; lon: number; count: number; meanM: number; covered: string[] } | null =
    null;
  const rows = Math.round((bounds.latMax - bounds.latMin) / step);
  const cols = Math.round((bounds.lonMax - bounds.lonMin) / step);
  for (let i = 0; i <= rows; i++) {
    const lat = round5(bounds.latMin + i * step);
    for (let j = 0; j <= cols; j++) {
      const lon = round5(bounds.lonMin + j * step);
      let sum = 0;
      const covered: string[] = [];
      for (const [route, stops] of routes) {
        let nearest = Infinity;
        for (const s of stops) nearest = Math.min(nearest, haversineMeters(lat, lon, s.lat, s.lon));
        if (nearest <= radius) {
          covered.push(route);
          sum += nearest;
        }
      }
      if (!covered.length) continue;
      const meanM = sum / covered.length;
      const better =
        !best ||
        covered.length > best.count ||
        (covered.length === best.count &&
          (meanM < best.meanM - 1e-9 ||
            (Math.abs(meanM - best.meanM) <= 1e-9 &&
              (lat < best.lat || (lat === best.lat && lon < best.lon)))));
      if (better) best = { lat, lon, count: covered.length, meanM, covered };
    }
  }
  if (!best) return null;

  let near: StopPoint | null = null;
  let nearD = Infinity;
  for (const [, stops] of routes) {
    for (const s of stops) {
      const d = haversineMeters(best.lat, best.lon, s.lat, s.lon);
      if (d < nearD) {
        nearD = d;
        near = s;
      }
    }
  }
  return {
    lat: best.lat,
    lon: best.lon,
    nearStopId: near!.id,
    nearStopName: near!.name,
    routes: sortSimRouteShortNames(best.covered),
    radiusMiles,
  };
}
