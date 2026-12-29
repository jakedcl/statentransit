import {
  MAX_STRIPES,
  overlapSegments,
  type LonLat,
  type OverlapSegment,
} from "@config/line-overlaps";
import { legendRouteOrder, routeMapColor } from "@config/route-palette";
import { INACTIVE_LINE_COLOR, mutedColor } from "./route-line-colors";
import {
  distinctOverlapDisplayColors,
  routeDisplayContext,
  routeLineMapColors,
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
 * Base line source: one feature per route-direction with `lc` / `lm` from
 * `routeLineMapColors`. Running routes are listed last so they draw over idle ones.
 */
export function styledLineFeatures(
  lines: GeoJSON.FeatureCollection,
  isActive: LineActivity,
  display: RouteLineDisplayContext = routeDisplayContext(null, false),
): GeoJSON.FeatureCollection {
  const live: GeoJSON.Feature[] = [];
  const idle: GeoJSON.Feature[] = [];
  for (const f of lines.features as LineFeature[]) {
    const route = String(f.properties?.route ?? "");
    const active = isActive(route);
    const color = String(f.properties?.color ?? routeMapColor(route));
    const { lc, lm } = routeLineMapColors(route, display);
    const props = { route, dir: f.properties?.dir, color, lc, lm };
    (active ? live : idle).push({ type: "Feature", properties: props, geometry: f.geometry });
  }
  return { type: "FeatureCollection", features: [...idle, ...live] };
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

/** Every `c{k}` / `m{k}` property is a color; `n` is how many stripes (1..MAX_STRIPES). */
export function overlapStripeFeatures(
  segments: readonly OverlapSegment[],
  display: RouteLineDisplayContext = routeDisplayContext(null, false),
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const seg of segments) {
    const list = distinctOverlapDisplayColors(seg.routes, display, MAX_STRIPES);
    if (!list.length) continue;
    const props: Record<string, string | number> = { n: list.length };
    list.forEach((c, k) => {
      props[`c${k}`] = c;
      props[`m${k}`] = c === INACTIVE_LINE_COLOR ? c : mutedColor(c);
    });
    features.push({
      type: "Feature",
      properties: props,
      geometry: { type: "LineString", coordinates: bundleDirection(seg.coordinates) },
    });
  }
  return { type: "FeatureCollection", features };
}

/** Shared-street stretches from the lines artifact (routes in legend order). */
export function sharedStreetSegments(
  lines: GeoJSON.FeatureCollection,
  overlapSets: readonly string[] | undefined,
): OverlapSegment[] {
  return overlapSegments(lines.features as never, overlapSets, legendRouteOrder);
}

export { MAX_STRIPES };