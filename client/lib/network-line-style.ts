import {
  MAX_STRIPES,
  mergeOverlapSegments,
  overlapSegments,
  subtractOverlapRanges,
  stripeColors,
  type LonLat,
  type OverlapLineFeature,
  type OverlapSegment,
} from "@config/line-overlaps";
import { legendRouteOrder, routeMapColor } from "@config/route-palette";
import { refineLineForMap } from "./bundle-line-geometry";

/** Routes that are not running: neutral grey, on the map and in the legend chips. */
export const INACTIVE_LINE_COLOR = "#b4bac4";

function parseColor(color: string): [number, number, number] | null {
  if (color.startsWith("#") && color.length === 7) {
    const n = parseInt(color.slice(1), 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = color.match(/hsl\(\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*\)/);
  if (!m) return null;
  const h = Number(m[1]) / 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  return hslToRgb(h, s, l);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const x = (t + 1) % 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [
    Math.round(channel(h + 1 / 3) * 255),
    Math.round(channel(h) * 255),
    Math.round(channel(h - 1 / 3) * 255),
  ];
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn
      ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
      : max === gn
        ? ((bn - rn) / d + 2) / 6
        : ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

const MUTE_SATURATION = 0.42;
const MUTE_LIGHTEN = 0.5;

/**
 * The same hue, less saturated and lighter: how running lines look while another
 * route is highlighted. Still reads as the route's color, never neutral grey.
 */
export function mutedColor(color: string): string {
  const rgb = parseColor(color);
  if (!rgb) return color;
  const [h, s, l] = rgbToHsl(rgb);
  const [r, g, b] = hslToRgb(h, s * MUTE_SATURATION, l + (0.8 - l) * MUTE_LIGHTEN);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export type LineActivity = (route: string) => boolean;

/** `null` means "unknown yet": draw every line normally. */
export function activityFor(active: ReadonlySet<string> | null): LineActivity {
  return active ? (route) => active.has(route) : () => true;
}

type LineFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>;

function refineFeatureGeometry(
  geometry: GeoJSON.LineString | GeoJSON.MultiLineString,
): GeoJSON.LineString | GeoJSON.MultiLineString {
  if (geometry.type === "LineString") {
    return {
      type: "LineString",
      coordinates: refineLineForMap(geometry.coordinates as LonLat[]),
    };
  }
  return {
    type: "MultiLineString",
    coordinates: geometry.coordinates.map((run) =>
      refineLineForMap(run as LonLat[]),
    ),
  };
}

/**
 * Base line source: one feature per route-direction with `lc` (normal color) and `lm`
 * (muted color), grey for routes that are not running. Running routes are listed last
 * so they draw over grey ones.
 */
export function styledLineFeatures(
  lines: GeoJSON.FeatureCollection,
  isActive: LineActivity,
): GeoJSON.FeatureCollection {
  const live: GeoJSON.Feature[] = [];
  const idle: GeoJSON.Feature[] = [];
  for (const f of lines.features as LineFeature[]) {
    const route = String(f.properties?.route ?? "");
    const active = isActive(route);
    const color = String(f.properties?.color ?? routeMapColor(route));
    const props = {
      route,
      dir: f.properties?.dir,
      color,
      lc: active ? color : INACTIVE_LINE_COLOR,
      lm: active ? mutedColor(color) : INACTIVE_LINE_COLOR,
    };
    const ov = f.properties?.ov as number[] | undefined;
    const baseGeom = subtractOverlapRanges(
      f.geometry as OverlapLineFeature["geometry"],
      ov,
    );
    const refined = refineFeatureGeometry(baseGeom);
    const empty =
      refined.type === "LineString"
        ? refined.coordinates.length < 2
        : refined.coordinates.every((run) => run.length < 2);
    if (empty) continue;
    (active ? live : idle).push({
      type: "Feature",
      properties: props,
      geometry: refined,
    });
  }
  return { type: "FeatureCollection", features: [...idle, ...live] };
}

/** Every `c{k}` / `m{k}` property is a color; `n` is how many stripes (1..MAX_STRIPES). */
export function overlapStripeFeatures(
  segments: readonly OverlapSegment[],
  isActive: LineActivity,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const seg of segments) {
    const colors = stripeColors(seg.routes, isActive, routeMapColor, MAX_STRIPES, INACTIVE_LINE_COLOR);
    const list = colors.length ? colors : [INACTIVE_LINE_COLOR];
    const props: Record<string, string | number> = {
      n: list.length,
      routes: seg.routes.join(" "),
    };
    list.forEach((c, k) => {
      props[`c${k}`] = c;
      props[`m${k}`] = c === INACTIVE_LINE_COLOR ? c : mutedColor(c);
    });
    const coordinates = refineLineForMap(seg.coordinates as LonLat[]);
    features.push({
      type: "Feature",
      properties: props,
      geometry: { type: "LineString", coordinates },
    });
  }
  return { type: "FeatureCollection", features };
}

/**
 * Zoomed-out shared streets: one continuous centerline per stretch, per stripe layer;
 * side-by-side spacing comes from MapLibre `line-offset` (see bundle layers).
 */
export function overlapBundleFeatures(
  segments: readonly OverlapSegment[],
  isActive: LineActivity,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const seg of segments) {
    const center = refineLineForMap(seg.coordinates as LonLat[]);
    const colors = stripeColors(seg.routes, isActive, routeMapColor, MAX_STRIPES, INACTIVE_LINE_COLOR);
    const list = colors.length ? colors : [INACTIVE_LINE_COLOR];
    const n = list.length;
    for (let k = 0; k < n; k++) {
      const props: Record<string, string | number> = { n, k, routes: seg.routes.join(" ") };
      list.forEach((c, i) => {
        props[`c${i}`] = c;
        props[`m${i}`] = c === INACTIVE_LINE_COLOR ? c : mutedColor(c);
      });
      features.push({
        type: "Feature",
        properties: props,
        geometry: { type: "LineString", coordinates: center },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** One centerline per shared stretch for invisible hit-testing (all zooms). */
export function overlapHitFeatures(
  segments: readonly OverlapSegment[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = segments.map((seg) => ({
    type: "Feature",
    properties: { routes: seg.routes.join(" ") },
    geometry: {
      type: "LineString",
      coordinates: refineLineForMap(seg.coordinates as LonLat[]),
    },
  }));
  return { type: "FeatureCollection", features };
}

/** Shared-street stretches from the lines artifact (routes in legend order). */
export function sharedStreetSegments(
  lines: GeoJSON.FeatureCollection,
  overlapSets: readonly string[] | undefined,
): OverlapSegment[] {
  return mergeOverlapSegments(
    overlapSegments(lines.features as never, overlapSets, legendRouteOrder),
  );
}

export { MAX_STRIPES };
