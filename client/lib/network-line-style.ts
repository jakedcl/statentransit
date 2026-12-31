import {
  MAX_STRIPES,
  addLineOverlaps,
  type OverlapLineFeature,
  overlapSegments,
  type LonLat,
  type OverlapSegment,
} from "@config/line-overlaps";
import { legendRouteOrder, routeMapColor } from "@config/route-palette";
import { INACTIVE_LINE_COLOR } from "./route-line-colors";
import {
  distinctOverlapDisplayColors,
  routeDisplayContext,
  routeLineBaseColor,
  type RouteLineDisplayContext,
} from "./route-line-display";

export {
  INACTIVE_LINE_COLOR,
  inactiveRouteColor,
  mutedColor,
} from "./route-line-colors";
export type { RouteLineDisplayContext } from "./route-line-display";
export { routeDisplayContext, routeLineBaseColor, routeLineDisplayKind } from "./route-line-display";

export type LineActivity = (route: string) => boolean;

/** `null` means "unknown yet": draw every line normally. */
export function activityFor(active: ReadonlySet<string> | null): LineActivity {
  return active ? (route) => active.has(route) : () => true;
}

type LineFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>;

/**
 * Keep every geometry available for taps. Paint background strokes first.
 */
export function styledLineFeatures(
  lines: GeoJSON.FeatureCollection,
  isActive: LineActivity,
  display: RouteLineDisplayContext = routeDisplayContext(null, false),
): GeoJSON.FeatureCollection {
  const background: GeoJSON.Feature[] = [];
  const live: GeoJSON.Feature[] = [];
  const idle: GeoJSON.Feature[] = [];
  for (const f of lines.features as LineFeature[]) {
    const route = String(f.properties?.route ?? "");
    const directional = display.byDirection?.[Number(f.properties?.dir)];
    const active = directional ? directional.has(route) : isActive(route);
    const color = String(f.properties?.color ?? routeMapColor(route));
    const opposite = Boolean(f.properties?.opposite);
    const context = directional ? { ...display, activeRoutes: directional } : display;
    const lc = opposite ? INACTIVE_LINE_COLOR : routeLineBaseColor(route, context);
    const weight = lc === INACTIVE_LINE_COLOR ? 0.68 : display.picked.includes(route) ? 1.24 : 1;
    const props = { route, dir: f.properties?.dir, color, lc, opposite, weight };
    const group = lc === INACTIVE_LINE_COLOR ? background : active || weight > 1 ? live : idle;
    group.push({ type: "Feature", properties: props, geometry: f.geometry });
  }
  return { type: "FeatureCollection", features: [...background, ...idle, ...live] };
}

/**
 * Both directions of a shared street, drawn the same way (roughly west to east), so each
 * color keeps its side of the bundle. The lean matches the island's roads: none of the
 * shared ones run close to north-northwest, where the choice would flip back and forth.
 */
export function bundleDirection(coordinates: LonLat[]): LonLat[] {
  const [x0, y0] = coordinates[0];
  const [x1, y1] = coordinates[coordinates.length - 1];
  return (x1 - x0) * 0.76 + (y1 - y0) * 0.3 < 0 ? [...coordinates].reverse() : coordinates;
}

type StripeFeature = GeoJSON.Feature<GeoJSON.LineString>;

const EARTH_R_M = 6_371_000;
/** Join slices whose ends meet; GTFS vertices are shared, with a little slack for rounding. */
const STITCH_END_M = 12;
/** Drop a shorter reverse-direction copy that sits on the same street as a longer stripe. */
const PARALLEL_M = 15;

function haversineMeters(a: LonLat, b: LonLat): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function polylineLengthM(coords: readonly LonLat[]): number {
  let m = 0;
  for (let i = 1; i < coords.length; i++) m += haversineMeters(coords[i - 1]!, coords[i]!);
  return m;
}

function pointToSegmentM(p: LonLat, a: LonLat, b: LonLat): number {
  const lat0 = ((a[1] + b[1]) / 2) * (Math.PI / 180);
  const mx = (lon: number) => lon * Math.cos(lat0) * 111_320;
  const my = (lat: number) => lat * 110_540;
  const ax = mx(a[0]);
  const ay = my(a[1]);
  const bx = mx(b[0]);
  const by = my(b[1]);
  const px = mx(p[0]);
  const py = my(p[1]);
  const dx = bx - ax;
  const dy = by - ay;
  const denom = dx * dx + dy * dy;
  const t = denom === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / denom));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function stripeColorKey(props: GeoJSON.GeoJsonProperties): string {
  const n = Number(props?.n ?? 1);
  const parts = [String(n), String(props?.weight)];
  for (let k = 0; k < n; k++) {
    parts.push(String(props?.[`c${k}`] ?? ""));
  }
  return parts.join("|");
}

function endsNearM(a: LonLat, b: LonLat, toleranceM: number): boolean {
  return haversineMeters(a, b) <= toleranceM;
}

/**
 * Shared streets are sliced wherever the route set changes, which leaves hundreds of
 * short pieces. MapLibre `line-offset` breaks those pieces into dashes, so join touching
 * slices that paint the same colors into one continuous stripe.
 */
export function stitchStripeFeatures(features: readonly StripeFeature[]): StripeFeature[] {
  if (features.length <= 1) return [...features];
  const byColor = new Map<string, StripeFeature[]>();
  for (const feature of features) {
    const key = stripeColorKey(feature.properties);
    const list = byColor.get(key);
    if (list) list.push(feature);
    else byColor.set(key, [feature]);
  }
  const out: StripeFeature[] = [];
  for (const group of byColor.values()) out.push(...stitchOneColor(group));
  return out;
}

function stitchOneColor(group: StripeFeature[]): StripeFeature[] {
  const unused = new Set(group.map((_, i) => i));
  const chains: StripeFeature[] = [];
  while (unused.size > 0) {
    let seed = [...unused][0]!;
    let bestLen = polylineLengthM(group[seed]!.geometry.coordinates as LonLat[]);
    for (const i of unused) {
      const len = polylineLengthM(group[i]!.geometry.coordinates as LonLat[]);
      if (len > bestLen) {
        bestLen = len;
        seed = i;
      }
    }
    unused.delete(seed);
    let coords = (group[seed]!.geometry.coordinates as LonLat[]).slice();
    const properties = group[seed]!.properties;
    let extended = true;
    while (extended) {
      extended = false;
      for (const i of [...unused]) {
        const next = group[i]!.geometry.coordinates as LonLat[];
        if (next.length < 2) {
          unused.delete(i);
          continue;
        }
        if (endsNearM(coords[0]!, next[next.length - 1]!, STITCH_END_M)) {
          coords = [...next.slice(0, -1), ...coords];
          unused.delete(i);
          extended = true;
          break;
        }
        if (endsNearM(coords[coords.length - 1]!, next[0]!, STITCH_END_M)) {
          coords = [...coords, ...next.slice(1)];
          unused.delete(i);
          extended = true;
          break;
        }
        if (endsNearM(coords[coords.length - 1]!, next[next.length - 1]!, STITCH_END_M)) {
          coords = [...coords, ...next.slice(0, -1).reverse()];
          unused.delete(i);
          extended = true;
          break;
        }
        if (endsNearM(coords[0]!, next[0]!, STITCH_END_M)) {
          coords = [...next.slice(1).reverse(), ...coords];
          unused.delete(i);
          extended = true;
          break;
        }
      }
    }
    if (coords.length >= 2) {
      chains.push({
        type: "Feature",
        properties,
        geometry: { type: "LineString", coordinates: coords },
      });
    }
  }
  return chains;
}

function chainLiesAlong(coords: readonly LonLat[], other: readonly LonLat[], maxM: number): boolean {
  if (coords.length < 2 || other.length < 2) return false;
  const samples = [coords[0]!, coords[Math.floor(coords.length / 2)]!, coords[coords.length - 1]!];
  return samples.every((p) => {
    let best = Infinity;
    for (let i = 0; i < other.length - 1; i++) {
      best = Math.min(best, pointToSegmentM(p, other[i]!, other[i + 1]!));
    }
    return best <= maxM;
  });
}

/** Keep the longest stripe when the opposite direction drew the same colors on the same street. */
export function dedupeParallelStripeFeatures(features: readonly StripeFeature[]): StripeFeature[] {
  const scored = features
    .map((feature) => ({
      feature,
      len: polylineLengthM(feature.geometry.coordinates as LonLat[]),
    }))
    .sort((a, b) => b.len - a.len);
  const keep: StripeFeature[] = [];
  for (const { feature, len } of scored) {
    const key = stripeColorKey(feature.properties);
    const coords = feature.geometry.coordinates as LonLat[];
    const dominated = keep.some((other) => {
      if (stripeColorKey(other.properties) !== key) return false;
      const otherLen = polylineLengthM(other.geometry.coordinates as LonLat[]);
      if (len > otherLen * 0.98) return false;
      return chainLiesAlong(coords, other.geometry.coordinates as LonLat[], PARALLEL_M);
    });
    if (!dominated) keep.push(feature);
  }
  return keep;
}

type StreetSegment = OverlapSegment & { members?: { route: string; dir: number }[] };
const directionalSegments = new WeakMap<GeoJSON.FeatureCollection, StreetSegment[]>();

/** The prebuilt bundles store route names only. Split where a direction joins or
 * leaves a street once per network, keeping service updates out of the geometry pass. */
export function directionalStreetSegments(lines: GeoJSON.FeatureCollection): StreetSegment[] {
  const cached = directionalSegments.get(lines);
  if (cached) return cached;
  const source = lines.features as OverlapLineFeature[];
  const indexed = source.map((feature, index) => ({
    ...feature, properties: { ...feature.properties, route: String(index) },
  }));
  const { features, overlapSets } = addLineOverlaps(indexed);
  const result: StreetSegment[] = [];
  for (const segment of overlapSegments(features, overlapSets)) {
    const members = segment.routes.map((index) => source[Number(index)].properties);
    const routes = [...new Set(members.map((m) => m.route))];
    if (routes.length < 2) continue;
    result.push({ ...segment, routes: legendRouteOrder(routes), members });
  }
  directionalSegments.set(lines, result);
  return result;
}

/** Every `c{k}` property is a color; `n` is how many stripes (1..MAX_STRIPES). */
export function overlapStripeFeatures(
  segments: readonly StreetSegment[],
  display: RouteLineDisplayContext = routeDisplayContext(null, false),
): GeoJSON.FeatureCollection {
  const features: StripeFeature[] = [];
  for (const seg of segments) {
    let context = display;
    if (seg.members && display.byDirection) {
      const activeRoutes = new Set<string>();
      for (const { route, dir } of seg.members) {
        if (display.byDirection[dir]?.has(route)) activeRoutes.add(route);
      }
      context = { ...display, activeRoutes };
    }
    const list = distinctOverlapDisplayColors(seg.routes, context, MAX_STRIPES);
    if (!list.length) continue;
    const picked = seg.routes.some((r) => display.picked.includes(r));
    const weight = list[0] === INACTIVE_LINE_COLOR ? 0.68 : picked ? 1.24 : 1;
    const props: Record<string, string | number> = { n: list.length, weight };
    list.forEach((c, k) => {
      props[`c${k}`] = c;
    });
    features.push({
      type: "Feature",
      properties: props,
      geometry: { type: "LineString", coordinates: seg.coordinates },
    });
  }
  return {
    type: "FeatureCollection",
    features: dedupeParallelStripeFeatures(stitchStripeFeatures(features)).map((feature) => ({
      ...feature,
      geometry: {
        type: "LineString",
        coordinates: bundleDirection(feature.geometry.coordinates as LonLat[]),
      },
    })),
  };
}

/** Shared-street stretches from the lines artifact (routes in legend order). */
export function sharedStreetSegments(
  lines: GeoJSON.FeatureCollection,
  overlapSets: readonly string[] | undefined,
): OverlapSegment[] {
  return overlapSegments(lines.features as never, overlapSets, legendRouteOrder);
}

export { MAX_STRIPES };