/**
 * Shared street detection for the network map.
 *
 * Route shapes come from MTA street geometry, so two routes on the same street share
 * exact (5-decimal) vertices. The build step finds every edge used by more than one
 * route and records, per line feature, the vertex ranges where a given set of routes
 * overlaps (`properties.ov`) plus a table of those route sets (`overlapSets`). Every
 * feature tags its own shared edges. The client slices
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
  const out = features.map((f) => {
    const ov: number[] = [];
    runsOf(f.geometry).forEach((run, runIdx) => {
      let open = -1; // index in `ov` of the quadruple being extended
      for (let i = 0; i < run.length - 1; i++) {
        const key = edgeKey(run[i], run[i + 1]);
        const routes = routesOnEdge.get(key)!;
        if (routes.size < 2) {
          open = -1;
          continue;
        }
        let setKey = [...routes].sort().join(" ");
        if (open >= 0 && ov[open + 2] === i) {
          const prevKey = sets[ov[open + 3]!]!;
          if (prevKey !== setKey) {
            setKey = [...new Set([...prevKey.split(" "), ...setKey.split(" ")])]
              .sort()
              .join(" ");
          }
          let idx = setIndex.get(setKey);
          if (idx === undefined) {
            idx = sets.length;
            sets.push(setKey);
            setIndex.set(setKey, idx);
          }
          ov[open + 3] = idx;
          ov[open + 2] = i + 1;
          continue;
        }
        let idx = setIndex.get(setKey);
        if (idx === undefined) {
          idx = sets.length;
          sets.push(setKey);
          setIndex.set(setKey, idx);
        }
        open = ov.length;
        ov.push(runIdx, i, i + 1, idx);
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
const EARTH_R_M = 6_371_000;

function haversineMeters(a: LonLat, b: LonLat): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function polylineLengthM(coords: LonLat[]): number {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += haversineMeters(coords[i - 1], coords[i]);
  return m;
}

function endsNearM(a: LonLat, b: LonLat, toleranceM: number): boolean {
  return haversineMeters(a, b) <= toleranceM;
}

/** Stitch same-route-set slices into continuous polylines; drop parallel duplicates. */
export function mergeOverlapSegments(segments: readonly OverlapSegment[]): OverlapSegment[] {
  if (segments.length <= 1) return [...segments];
  const byRoutes = new Map<string, OverlapSegment[]>();
  for (const seg of segments) {
    const key = seg.routes.join(" ");
    const list = byRoutes.get(key);
    if (list) list.push(seg);
    else byRoutes.set(key, [seg]);
  }
  const out: OverlapSegment[] = [];
  for (const group of byRoutes.values()) out.push(...mergeOneRouteSet(group));
  return out;
}

const MERGE_END_M = 10;
const DEDUPE_END_M = 18;

function mergeOneRouteSet(group: OverlapSegment[]): OverlapSegment[] {
  const unused = new Set(group.map((_, i) => i));
  const chains: OverlapSegment[] = [];
  while (unused.size > 0) {
    let seed = [...unused][0];
    let bestLen = polylineLengthM(group[seed].coordinates);
    for (const i of unused) {
      const len = polylineLengthM(group[i].coordinates);
      if (len > bestLen) {
        bestLen = len;
        seed = i;
      }
    }
    unused.delete(seed);
    let coords = group[seed].coordinates.slice();
    const routes = group[seed].routes;
    let extended = true;
    while (extended) {
      extended = false;
      for (const i of [...unused]) {
        const c = group[i].coordinates;
        if (c.length < 2) {
          unused.delete(i);
          continue;
        }
        if (endsNearM(coords[0]!, c[c.length - 1]!, MERGE_END_M)) {
          coords = [...c.slice(0, -1), ...coords];
          unused.delete(i);
          extended = true;
          break;
        }
        if (endsNearM(coords[coords.length - 1]!, c[0]!, MERGE_END_M)) {
          coords = [...coords, ...c.slice(1)];
          unused.delete(i);
          extended = true;
          break;
        }
        if (endsNearM(coords[coords.length - 1]!, c[c.length - 1]!, MERGE_END_M)) {
          if (
            coords.length >= 2 &&
            c.length >= 2 &&
            endsNearM(coords[0]!, c[0]!, MERGE_END_M)
          ) {
            unused.delete(i);
            extended = true;
            break;
          }
          coords = [...coords, ...c.slice(0, -1).reverse()];
          unused.delete(i);
          extended = true;
          break;
        }
        if (
          endsNearM(coords[0]!, c[0]!, MERGE_END_M) &&
          c.length >= 2 &&
          endsNearM(coords[Math.min(1, coords.length - 1)]!, c[1]!, MERGE_END_M)
        ) {
          // Same run tagged twice (different owning features): drop the duplicate.
          unused.delete(i);
          extended = true;
          break;
        }
      }
    }
    coords = dedupeConsecutiveCoords(coords);
    if (coords.length >= 2) chains.push({ routes, coordinates: coords });
  }
  return dedupeParallelChains(chains);
}

function dedupeConsecutiveCoords(coords: LonLat[]): LonLat[] {
  const out: LonLat[] = [];
  for (const c of coords) {
    const prev = out.at(-1);
    if (!prev || prev[0] !== c[0] || prev[1] !== c[1]) out.push(c);
  }
  return out;
}

function dedupeParallelChains(chains: OverlapSegment[]): OverlapSegment[] {
  const keep: OverlapSegment[] = [];
  for (const seg of chains.sort(
    (a, b) => polylineLengthM(b.coordinates) - polylineLengthM(a.coordinates),
  )) {
    const dominated = keep.some((other) => {
      if (seg.routes.join(" ") !== other.routes.join(" ")) return false;
      const a0 = seg.coordinates[0]!;
      const a1 = seg.coordinates.at(-1)!;
      const b0 = other.coordinates[0]!;
      const b1 = other.coordinates.at(-1)!;
      return (
        endsNearM(a0, b0, DEDUPE_END_M) &&
        endsNearM(a1, b1, DEDUPE_END_M) &&
        polylineLengthM(seg.coordinates) <= polylineLengthM(other.coordinates) * 0.98
      );
    });
    if (!dominated) keep.push(seg);
  }
  return keep;
}

/** Remove tagged overlap vertex ranges so base lines do not draw under striped layers. */
export function subtractOverlapRanges(geometry: LineGeometry, ov: number[] | undefined): LineGeometry {
  if (!ov?.length) return geometry;
  const runs = runsOf(geometry);
  const skip: boolean[][] = runs.map((run) => run.map(() => false));
  for (let i = 0; i + 3 < ov.length; i += 4) {
    const runIdx = ov[i]!;
    const from = ov[i + 1]!;
    const to = ov[i + 2]!;
    const run = runs[runIdx];
    if (!run) continue;
    for (let v = from; v <= to && v < run.length; v++) skip[runIdx]![v] = true;
  }
  const outRuns: LonLat[][] = [];
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r]!;
    let start = -1;
    for (let v = 0; v < run.length; v++) {
      const omitted = skip[r]![v];
      if (!omitted) {
        if (start < 0) start = v;
      } else if (start >= 0) {
        if (v - start >= 1) outRuns.push(run.slice(start, v));
        start = -1;
      }
    }
    if (start >= 0 && run.length - start >= 2) outRuns.push(run.slice(start));
  }
  const trimmed = outRuns.filter((run) => run.length >= 2);
  if (trimmed.length === 0) {
    return { type: "LineString", coordinates: [] };
  }
  if (trimmed.length === 1) return { type: "LineString", coordinates: trimmed[0]! };
  return { type: "MultiLineString", coordinates: trimmed };
}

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
 * The colors to alternate on a shared stretch: one entry per distinct color among the
 * routes on it (identical colors collapse, so SIM1/SIM3/SIM31 gives red/blue, never
 * red/blue/blue). A route that is not running contributes `inactiveColor` (one grey
 * stripe however many idle routes share the street). Without `inactiveColor` idle
 * routes are left out.
 */
export function stripeColors(
  routes: readonly string[],
  isActive: (route: string) => boolean,
  colorOf: (route: string) => string,
  max: number = MAX_STRIPES,
  inactiveColor?: string,
): string[] {
  const seen = new Set<string>();
  for (const route of routes) {
    if (isActive(route)) seen.add(colorOf(route));
    else if (inactiveColor !== undefined) seen.add(inactiveColor);
    if (seen.size >= max) break;
  }
  return [...seen];
}
