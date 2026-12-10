/**
 * Shared street detection for the network map.
 *
 * Route shapes come from MTA street geometry, so two routes on the same street share
 * exact (5-decimal) vertices. The build step finds every edge used by more than one
 * route and records, per line feature, the vertex ranges where a given set of routes
 * overlaps (`properties.ov`) plus a table of those route sets (`overlapSets`). Each
 * shared edge is owned by exactly one feature, so it is listed once. The client slices
 * those ranges out of the geometry it already has and stripes them in the colors of
 * the routes that are running; no geometry is duplicated in the data.
 */

export type LonLat = [number, number];

type LineGeometry =
  | { type: "LineString"; coordinates: LonLat[] }
  | { type: "MultiLineString"; coordinates: LonLat[][] };

export type OverlapLineFeature = {
  type: "Feature";
  properties: { route: string; dir: number; color: string; ov?: number[] } & Record<string, unknown>;
  geometry: LineGeometry;
};

/** Most colors alternated on one stretch of street. */
export const MAX_STRIPES = 4;

function runsOf(geometry: LineGeometry): LonLat[][] {
  return geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
}

function edgeKey(a: LonLat, b: LonLat): string {
  const ka = `${a[0]},${a[1]}`;
  const kb = `${b[0]},${b[1]}`;
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

/**
 * Build step. Returns copies of the features with `properties.ov` set to a flat list of
 * `[run, fromVertex, toVertex, setIndex]` quadruples, and the route-set table
 * (space-separated, sorted route names) those indexes point into.
 */
export function addLineOverlaps<F extends OverlapLineFeature>(
  features: F[],
): { features: F[]; overlapSets: string[] } {
  const routesOnEdge = new Map<string, Set<string>>();
  for (const f of features) {
    for (const run of runsOf(f.geometry)) {
      for (let i = 0; i < run.length - 1; i++) {
        const key = edgeKey(run[i], run[i + 1]);
        let set = routesOnEdge.get(key);
        if (!set) routesOnEdge.set(key, (set = new Set()));
        set.add(f.properties.route);
      }
    }
  }

  const sets: string[] = [];
  const setIndex = new Map<string, number>();
  const claimed = new Set<string>();
  const out = features.map((f) => {
    const ov: number[] = [];
    runsOf(f.geometry).forEach((run, runIdx) => {
      let open = -1; // index in `ov` of the quadruple being extended
      for (let i = 0; i < run.length - 1; i++) {
        const key = edgeKey(run[i], run[i + 1]);
        const routes = routesOnEdge.get(key)!;
        if (routes.size < 2 || claimed.has(key)) {
          open = -1;
          continue;
        }
        claimed.add(key);
        const setKey = [...routes].sort().join(" ");
        let idx = setIndex.get(setKey);
        if (idx === undefined) {
          idx = sets.length;
          sets.push(setKey);
          setIndex.set(setKey, idx);
        }
        if (open >= 0 && ov[open + 3] === idx && ov[open + 2] === i) {
          ov[open + 2] = i + 1;
        } else {
          open = ov.length;
          ov.push(runIdx, i, i + 1, idx);
        }
      }
    });
    const properties = { ...f.properties };
    delete properties.ov;
    if (ov.length) properties.ov = ov;
    return { ...f, properties } as F;
  });
  return { features: out, overlapSets: sets };
}

export type OverlapSegment = {
  /** Route short names sharing this stretch, in `orderRoutes` order. */
  routes: string[];
  coordinates: LonLat[];
};

/** Client: slice the tagged vertex ranges out of the line features. */
export function overlapSegments(
  features: ReadonlyArray<{
    properties?: { ov?: number[] } | null;
    geometry: LineGeometry | { type: string };
  }>,
  overlapSets: readonly string[] | undefined,
  /** Orders each set's routes (the client passes legend order so stripes are stable). */
  orderRoutes: (routes: string[]) => string[] = (routes) => routes,
): OverlapSegment[] {
  if (!overlapSets?.length) return [];
  const routesBySet = new Map<number, string[]>();
  const out: OverlapSegment[] = [];
  for (const f of features) {
    const ov = f.properties?.ov;
    if (!ov?.length) continue;
    const g = f.geometry;
    if (g.type !== "LineString" && g.type !== "MultiLineString") continue;
    const runs = runsOf(g as LineGeometry);
    for (let i = 0; i + 3 < ov.length; i += 4) {
      const run = runs[ov[i]];
      const set = overlapSets[ov[i + 3]];
      if (!run || set === undefined) continue;
      let routes = routesBySet.get(ov[i + 3]);
      if (!routes) routesBySet.set(ov[i + 3], (routes = orderRoutes(set.split(" "))));
      out.push({ routes, coordinates: run.slice(ov[i + 1], ov[i + 2] + 1) });
    }
  }
  return out;
}

/**
 * Low-level overlap color list for tests and build tooling. Map UI uses
 * `distinctOverlapDisplayColors` in `client/lib/route-line-display.ts`.
 * Resolves per route, then keeps first-seen distinct colors in route order.
 */
export function stripeColors(
  routes: readonly string[],
  isActive: (route: string) => boolean,
  colorOf: (route: string) => string,
  max: number = MAX_STRIPES,
  idle?: { grey?: string; colorOf?: (route: string) => string },
): string[] {
  const resolved: string[] = [];
  for (const route of routes) {
    if (isActive(route)) resolved.push(colorOf(route));
    else if (idle?.colorOf) resolved.push(idle.colorOf(route));
    else if (idle?.grey !== undefined) resolved.push(idle.grey);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const color of resolved) {
    if (seen.has(color)) continue;
    seen.add(color);
    out.push(color);
    if (out.length >= max) break;
  }
  return out;
}
