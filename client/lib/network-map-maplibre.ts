import maplibregl, {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MlMap,
  type PaddingOptions,
  type PointLike,
  type SourceSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MAX_BOUNDS } from "@config/network-map";
import { legendRouteOrder } from "@config/route-palette";
import { ensureMaplibreCss } from "./maplibre-css";
import {
  MAX_STRIPES,
  activityFor,
  overlapBundleFeatures,
  overlapHitFeatures,
  overlapStripeFeatures,
  sharedStreetSegments,
  styledLineFeatures,
} from "./network-line-style";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import type { NetworkMapLinesPayload } from "./types";

/** OpenFreeMap vector basemap (OpenMapTiles schema): stays sharp when overzoomed. */
const BASEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const BASEMAP_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const BASEMAP_TIMEOUT_MS = 6_000;
const ESRI_BASE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";

const LINE_SOURCE = "network-lines";
/** Stretches shared by several routes, drawn as alternating colored dashes. */
const OVERLAP_SOURCE = "network-overlaps";
/** Pre-offset stripe geometries for zoomed-out bundles (`line-offset` per stripe). */
const OVERLAP_BUNDLE_SOURCE = "network-overlap-bundles";
/** Wide invisible lines on shared stretches for tap hit-testing. */
const OVERLAP_HIT_SOURCE = "network-overlap-hit";
export const NETWORK_OVERLAP_HIT_LAYER = "network-overlap-hit";
const STOP_SOURCE = "network-stops";
export const NETWORK_LINE_BASE_LAYER = "network-line-base";
export const NETWORK_LINE_HIT_LAYER = "network-line-hit";
export const NETWORK_LINE_HIGHLIGHT_LAYER = "network-line-highlight";
const OVERLAP_SOLID_LAYER = "network-overlap-solid";
const OVERLAP_DASH_BASE_LAYER = "network-overlap-dash-base";
const overlapDashLayer = (n: number, k: number) => `network-overlap-n${n}-k${k}`;
const overlapBundleLayer = (n: number, k: number) => `network-overlap-bundle-n${n}-k${k}`;
/**
 * Below this zoom shared streets are drawn as side-by-side colored lines (a bundle, like a
 * subway map) instead of alternating dashes: dashes restart on every short shared stretch
 * and turn to noise when zoomed out.
 */
const OVERLAP_DASH_MIN_ZOOM = 16;
const NETWORK_LINE_CASING_LAYER = "network-line-highlight-casing";
export const NETWORK_STOP_LAYER = "network-stop-circles";
const NETWORK_STOP_SELECTED_LAYER = "network-stop-circles-selected";
/** Invisible circles for stop hit-testing (above visual stop layers). */
export const NETWORK_STOP_HIT_LAYER = "network-stop-hit-circles";
/**
 * Stops are only pickable where their dots are drawn: every stop from zoom 13, and the
 * highlighted route's stops from zoom 11. Otherwise the large hit area steals clicks
 * meant for the route line.
 */
const STOP_HIT_LAYERS = [NETWORK_STOP_HIT_LAYER, NETWORK_STOP_SELECTED_LAYER];
const LINE_HIT_LAYER_IDS = [
  NETWORK_OVERLAP_HIT_LAYER,
  NETWORK_LINE_HIT_LAYER,
  NETWORK_LINE_BASE_LAYER,
  NETWORK_LINE_HIGHLIGHT_LAYER,
];
function lineHitPaddingPx(): number {
  if (typeof window === "undefined") return 12;
  return window.matchMedia("(pointer: coarse)").matches ? 28 : 12;
}

/** Screen radius for accepting a stop pick; grows when zoomed in and on touch devices. */
function stopTouchRadiusPx(zoom: number): number {
  const coarse =
    typeof window !== "undefined" &&
    window.matchMedia("(pointer: coarse)").matches;
  const base = zoom < 12 ? 11 : zoom < 14 ? 15 : 19;
  return coarse ? base + 6 : base;
}

function stopFeaturesAt(
  map: MlMap,
  point: maplibregl.Point,
): maplibregl.MapGeoJSONFeature[] {
  const radius = stopTouchRadiusPx(map.getZoom());
  const feats = map.queryRenderedFeatures(
    [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ],
    { layers: STOP_HIT_LAYERS.filter((id) => map.getLayer(id)) },
  );
  return feats
    .map((feat) => {
      if (feat.geometry.type !== "Point") return null;
      const [lon, lat] = feat.geometry.coordinates;
      const p = map.project([lon, lat]);
      const dist = Math.hypot(p.x - point.x, p.y - point.y);
      return { feat, dist };
    })
    .filter((row): row is { feat: maplibregl.MapGeoJSONFeature; dist: number } =>
      row != null,
    )
    .sort((a, b) => a.dist - b.dist)
    .filter((row) => row.dist <= radius)
    .map((row) => row.feat);
}

function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function screenDistToLineFeature(
  map: MlMap,
  point: maplibregl.Point,
  feat: maplibregl.MapGeoJSONFeature,
): number {
  const geom = feat.geometry;
  const runs =
    geom.type === "LineString"
      ? [geom.coordinates]
      : geom.type === "MultiLineString"
        ? geom.coordinates
        : [];
  let min = Infinity;
  for (const run of runs) {
    for (let i = 1; i < run.length; i++) {
      const a = map.project(run[i - 1] as [number, number]);
      const b = map.project(run[i] as [number, number]);
      min = Math.min(min, distPointToSegment(point.x, point.y, a.x, a.y, b.x, b.y));
    }
  }
  return min;
}

function routesOnLineFeature(feat: maplibregl.MapGeoJSONFeature): string[] {
  const routes: string[] = [];
  const r = feat.properties?.route;
  if (typeof r === "string" && r) routes.push(r);
  const shared = feat.properties?.routes;
  if (typeof shared === "string") {
    for (const name of shared.split(" ")) {
      if (name) routes.push(name);
    }
  }
  return routes;
}

/** Closest line under the tap; ties within a few px merge (same shared stretch). */
function linePickRoutes(
  map: MlMap,
  point: maplibregl.Point,
  feats: maplibregl.MapGeoJSONFeature[],
): string[] {
  const ranked = feats
    .map((feat) => ({ feat, dist: screenDistToLineFeature(map, point, feat) }))
    .filter((row) => row.dist < Infinity)
    .sort((a, b) => a.dist - b.dist);
  if (!ranked.length) return [];
  return legendRouteOrder(routesOnLineFeature(ranked[0].feat));
}

const MAX_ZOOM = 19;

const NO_ROUTE = "";

/**
 * Color property for the current state: full route colors while nothing is highlighted,
 * muted (same hue, less saturated) while a route is. `k` picks a stripe on shared streets.
 */
const lineColor = (muted: boolean, k?: number): ExpressionSpecification =>
  ["get", k === undefined ? (muted ? "lm" : "lc") : `${muted ? "m" : "c"}${k}`];
/**
 * One stripe's length, in line widths, by zoom. Lines get thinner on screen as you zoom
 * out, so the stripes grow (in widths) to stay chunky instead of turning into noise.
 */
const STRIPE_DASH_BY_ZOOM: ReadonlyArray<readonly [minZoom: number, dash: number]> = [
  [0, 16],
  [9, 12],
  [11, 8],
  [13, 6],
  [15, 5],
];

/**
 * Stripe `k` of `n` on a shared stretch: a dash of one stripe length every `n` stripes,
 * shifted by `k` stripes via a leading zero-length dash. Stripe 0 is the solid layer
 * underneath, so the gaps between the others always show a real color.
 */
export function stripeDasharray(n: number, k: number, d: number = 5): number[] {
  return k === n - 1 ? [0, k * d, d, 0] : [0, k * d, d, (n - 1 - k) * d];
}

/** Zoom-stepped version of `stripeDasharray` for the map style. */
function stripeDasharrayByZoom(n: number, k: number): ExpressionSpecification {
  const [[, first], ...rest] = STRIPE_DASH_BY_ZOOM;
  return [
    "step",
    ["zoom"],
    ["literal", stripeDasharray(n, k, first)],
    ...rest.flatMap(([z, d]) => [z, ["literal", stripeDasharray(n, k, d)]]),
  ] as ExpressionSpecification;
}

const mutedWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 10, 1.25, 13, 2, 16, 3.5, 19, 5,
];
/** Shared streets are a touch wider than single lines so the stripes stay legible. */
const overlapWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 8, 2.4, 10, 3, 13, 3.6, 16, 5.2, 19, 7,
];
/** One stripe of a zoomed-out bundle; adjacent stripes are flush (offset step = width). */
const BUNDLE_WIDTH_STOPS: ReadonlyArray<readonly [number, number]> = [
  [6, 1.35],
  [10, 1.65],
  [12, 2.1],
  [14, 2.6],
  [16, 3.1],
];
const bundleWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], ...BUNDLE_WIDTH_STOPS.flat(),
] as ExpressionSpecification;
const bundleStripeIndex: ExpressionSpecification = [
  "-",
  ["get", "k"],
  ["/", ["-", ["get", "n"], 1], 2],
];
/** Flush adjacent stripes: offset = stripe index × width (`zoom` only at top level). */
const bundleLineOffset: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...BUNDLE_WIDTH_STOPS.flatMap(([z, w]) => [z, ["*", bundleStripeIndex, w]]),
] as ExpressionSpecification;
const overlapHitWidth: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  22,
  11,
  26,
  14,
  30,
  17,
  34,
];
const bundleCasingWidth: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  ...BUNDLE_WIDTH_STOPS.flatMap(([z, w]) => [z, ["+", ["*", ["get", "n"], w], 2]]),
] as ExpressionSpecification;

const highlightWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 10, 3, 13, 4.5, 16, 7, 19, 10,
];
const casingWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 10, 5, 13, 7, 16, 10.5, 19, 14,
];

function routeFilter(route: string): FilterSpecification {
  return ["==", ["get", "route"], route];
}

function stopServesRoute(route: string): ExpressionSpecification {
  return ["in", route, ["get", "routes"]];
}

export type NetworkMaplibreHandle = {
  map: MlMap;
  setGeometry: (lines: NetworkMapLinesPayload) => void;
  setSelectedRoute: (route: string | null) => void;
  /** Routes that are running; `null` (unknown yet) draws every line in its color. */
  setActiveRoutes: (routes: ReadonlySet<string> | null) => void;
  destroy: () => void;
};

export type CreateNetworkMaplibreOptions = {
  interactive?: boolean;
  attributionControl?: boolean;
  navigationControl?: boolean;
  /** Return true when the stop was handled (opens card, etc.). */
  onStopKeyPick?: (key: string) => boolean;
  /** Routes under a tapped line (legend order); never called with an empty list. */
  onRouteLinePick?: (routes: string[], point: { x: number; y: number }) => void;
  onMapClick?: () => void;
  onMoveEnd?: () => void;
};

function maxBounds(): [[number, number], [number, number]] {
  const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_MAX_BOUNDS;
  return [
    [lonMin, latMin],
    [lonMax, latMax],
  ];
}

export function networkMapFitBounds(
  map: MlMap,
  padding: number | PaddingOptions = 12,
  maxZoom = 13,
) {
  const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
  map.fitBounds(
    [
      [lonMin, latMin],
      [lonMax, latMax],
    ],
    { padding, maxZoom, duration: 0 },
  );
}

/** Fit the map viewport to one route's direction shapes (MapLibre lon/lat bounds). */
export function fitMapToRouteShapes(
  map: MlMap,
  routeId: string,
  shapes: RouteDirectionShapes | undefined,
  padding: number | PaddingOptions = 36,
  maxZoom = 15,
  duration = 0,
): boolean {
  const routeShapes = shapes?.[routeId];
  if (!routeShapes) return false;
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const poly of Object.values(routeShapes)) {
    for (const [lat, lon] of poly) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lon);
      east = Math.max(east, lon);
    }
  }
  if (!Number.isFinite(south)) return false;
  map.fitBounds(
    [
      [west, south],
      [east, north],
    ],
    { padding, maxZoom, duration },
  );
  return true;
}

export function recordMapView(host: HTMLElement, map: MlMap) {
  const c = map.getCenter();
  host.dataset.mapLat = String(c.lat);
  host.dataset.mapLon = String(c.lng);
  host.dataset.mapZoom = String(Math.round(map.getZoom() * 10) / 10);
}

let basemapStylePromise: Promise<StyleSpecification | null> | null = null;

function loadBasemapStyle(): Promise<StyleSpecification | null> {
  basemapStylePromise ??= (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), BASEMAP_TIMEOUT_MS);
    try {
      const res = await fetch(BASEMAP_STYLE_URL, { signal: ctrl.signal });
      if (!res.ok) return null;
      return (await res.json()) as StyleSpecification;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  return basemapStylePromise.then((style) => {
    if (!style) basemapStylePromise = null;
    return style;
  });
}

/** Basemap fills go under the route lines; its labels sit between faded and highlighted lines. */
function installVectorBasemap(map: MlMap, style: StyleSpecification) {
  if (typeof style.sprite === "string") map.setSprite(style.sprite);
  for (const [id, source] of Object.entries(style.sources)) {
    if (!map.getSource(id)) map.addSource(id, source as SourceSpecification);
  }
  for (const layer of style.layers) {
    if (layer.type === "background" || map.getLayer(layer.id)) continue;
    const before =
      layer.type === "symbol" ? NETWORK_LINE_CASING_LAYER : NETWORK_LINE_BASE_LAYER;
    map.addLayer(layer as LayerSpecification, before);
  }
}

/** Standalone style for maps without network lines (trip planner): vector basemap, Esri raster if it's down. */
export async function loadStandaloneBasemapStyle(): Promise<StyleSpecification> {
  const style = await loadBasemapStyle();
  if (style) return style;
  return {
    version: 8,
    sources: {
      "esri-base": { type: "raster", tiles: [ESRI_BASE], tileSize: 256, maxzoom: 16, attribution: "Tiles © Esri" },
      "esri-labels": { type: "raster", tiles: [ESRI_LABELS], tileSize: 256, maxzoom: 16 },
    },
    layers: [
      { id: "esri-base", type: "raster", source: "esri-base" },
      { id: "esri-labels", type: "raster", source: "esri-labels" },
    ],
  };
}

function installRasterBasemap(map: MlMap) {
  map.addSource("esri-base", {
    type: "raster",
    tiles: [ESRI_BASE],
    tileSize: 256,
    maxzoom: 16,
    attribution: "Tiles © Esri",
  });
  map.addSource("esri-labels", { type: "raster", tiles: [ESRI_LABELS], tileSize: 256, maxzoom: 16 });
  map.addLayer({ id: "esri-base", type: "raster", source: "esri-base" }, NETWORK_LINE_BASE_LAYER);
  map.addLayer(
    { id: "esri-labels", type: "raster", source: "esri-labels" },
    NETWORK_LINE_CASING_LAYER,
  );
}

function overlapDashLayers(): LayerSpecification[] {
  const layers: LayerSpecification[] = [];
  for (let n = 2; n <= MAX_STRIPES; n++) {
    for (let k = 1; k < n; k++) {
      layers.push({
        id: overlapDashLayer(n, k),
        type: "line",
        source: OVERLAP_SOURCE,
        minzoom: OVERLAP_DASH_MIN_ZOOM,
        filter: ["==", ["get", "n"], n],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": lineColor(false, k),
          "line-width": overlapWidth,
          "line-dasharray": stripeDasharrayByZoom(n, k),
        },
      });
    }
  }
  // Zoomed out: one shared outline per bundle, then flush adjacent stripes.
  for (let n = 2; n <= MAX_STRIPES; n++) {
    layers.push({
      id: `network-overlap-bundle-casing-n${n}`,
      type: "line",
      source: OVERLAP_BUNDLE_SOURCE,
      maxzoom: OVERLAP_DASH_MIN_ZOOM,
      filter: ["all", ["==", ["get", "n"], n], ["==", ["get", "k"], 0]],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": "#ffffff",
        "line-width": bundleCasingWidth,
      },
    });
    for (let k = 0; k < n; k++) {
      layers.push({
        id: overlapBundleLayer(n, k),
        type: "line",
        source: OVERLAP_BUNDLE_SOURCE,
        maxzoom: OVERLAP_DASH_MIN_ZOOM,
        filter: ["all", ["==", ["get", "n"], n], ["==", ["get", "k"], k]],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": lineColor(false, k),
          "line-width": bundleWidth,
          "line-offset": bundleLineOffset,
        },
      });
    }
  }
  return layers;
}

function initialStyle(): StyleSpecification {
  const empty = { type: "FeatureCollection" as const, features: [] };
  return {
    version: 8,
    glyphs: BASEMAP_GLYPHS,
    sources: {
      [LINE_SOURCE]: { type: "geojson", data: empty },
      [OVERLAP_SOURCE]: { type: "geojson", data: empty },
      [OVERLAP_BUNDLE_SOURCE]: { type: "geojson", data: empty },
      [OVERLAP_HIT_SOURCE]: { type: "geojson", data: empty },
      [STOP_SOURCE]: { type: "geojson", data: empty },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#f2f3f0" } },
      {
        id: NETWORK_LINE_BASE_LAYER,
        type: "line",
        source: LINE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": lineColor(false), "line-width": mutedWidth },
      },
      {
        id: OVERLAP_SOLID_LAYER,
        type: "line",
        source: OVERLAP_SOURCE,
        filter: ["==", ["get", "n"], 1],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": lineColor(false, 0), "line-width": overlapWidth },
      },
      {
        id: OVERLAP_DASH_BASE_LAYER,
        type: "line",
        source: OVERLAP_SOURCE,
        minzoom: OVERLAP_DASH_MIN_ZOOM,
        filter: [">=", ["get", "n"], 2],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": lineColor(false, 0), "line-width": overlapWidth },
      },
      ...overlapDashLayers(),
      {
        id: NETWORK_OVERLAP_HIT_LAYER,
        type: "line",
        source: OVERLAP_HIT_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#000000",
          "line-opacity": 0.001,
          "line-width": overlapHitWidth,
        },
      },
      {
        id: NETWORK_LINE_HIT_LAYER,
        type: "line",
        source: LINE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#000000",
          "line-opacity": 0.001,
          "line-width": overlapHitWidth,
        },
      },
      {
        id: NETWORK_LINE_CASING_LAYER,
        type: "line",
        source: LINE_SOURCE,
        filter: routeFilter(NO_ROUTE),
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#ffffff", "line-width": casingWidth },
      },
      {
        id: NETWORK_LINE_HIGHLIGHT_LAYER,
        type: "line",
        source: LINE_SOURCE,
        filter: routeFilter(NO_ROUTE),
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": highlightWidth },
      },
      {
        id: NETWORK_STOP_LAYER,
        type: "circle",
        source: STOP_SOURCE,
        minzoom: 13,
        paint: {
          "circle-radius": ["case", ["==", ["get", "dropOff"], 1], 2.5, 3.5],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#7d8797",
          "circle-stroke-width": 1.25,
        },
      },
      {
        id: NETWORK_STOP_SELECTED_LAYER,
        type: "circle",
        source: STOP_SOURCE,
        minzoom: 11,
        filter: stopServesRoute(NO_ROUTE),
        paint: {
          "circle-radius": ["case", ["==", ["get", "dropOff"], 1], 3.5, 4.5],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#0039a6",
          "circle-stroke-width": 2,
        },
      },
      {
        id: NETWORK_STOP_HIT_LAYER,
        type: "circle",
        source: STOP_SOURCE,
        minzoom: 13,
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            14,
            14,
            18,
            19,
            22,
          ],
          "circle-color": "#000000",
          "circle-opacity": 0.001,
          "circle-stroke-width": 0,
        },
      },
    ],
  };
}

export function createNetworkMaplibre(
  container: HTMLElement,
  options?: CreateNetworkMaplibreOptions,
): NetworkMaplibreHandle {
  ensureMaplibreCss();

  const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
  const center: [number, number] = [(lonMin + lonMax) / 2, (latMin + latMax) / 2];

  const map = new maplibregl.Map({
    container,
    style: initialStyle(),
    center,
    zoom: 11,
    minZoom: 9,
    maxZoom: MAX_ZOOM,
    maxBounds: maxBounds(),
    interactive: options?.interactive !== false,
    attributionControl: options?.attributionControl === false ? false : { compact: true },
    fadeDuration: 0,
  });

  let destroyed = false;
  let selectedRoute: string | null = null;
  let payload: NetworkMapLinesPayload | null = null;
  let segments: ReturnType<typeof sharedStreetSegments> = [];
  let activeRoutes: ReadonlySet<string> | null = null;
  let mutedState = false;

  map.on("load", () => {
    container.dataset.mapLines = "maplibre";
    map.resize();
    void loadBasemapStyle().then((style) => {
      if (destroyed) return;
      if (style) installVectorBasemap(map, style);
      else installRasterBasemap(map);
      container.dataset.basemap = style ? "openfreemap" : "esri";
    });
  });

  if (options?.navigationControl !== false && options?.interactive !== false) {
    // Zoom + compass share one control group in the top-right column.
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
  }

  const queryAround = (point: maplibregl.Point, layers: string[], pad: number) => {
    const present = layers.filter((id) => map.getLayer(id));
    if (!present.length) return [];
    const box: [PointLike, PointLike] = [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ];
    return map.queryRenderedFeatures(box, { layers: present });
  };

  const lineHitPx = lineHitPaddingPx();
  const lineHitLayers = () => LINE_HIT_LAYER_IDS.filter((id) => map.getLayer(id));
  const lineHit = (point: maplibregl.Point) =>
    queryAround(point, lineHitLayers(), lineHitPx);

  map.on("click", (e) => {
    if (options?.onStopKeyPick) {
      for (const feat of stopFeaturesAt(map, e.point)) {
        const key = feat.properties?.key;
        if (typeof key === "string" && options.onStopKeyPick(key)) return;
      }
    }
    if (options?.onRouteLinePick) {
      const routes = linePickRoutes(map, e.point, lineHit(e.point));
      if (routes.length) {
        options.onRouteLinePick(routes, { x: e.point.x, y: e.point.y });
        return;
      }
    }
    options?.onMapClick?.();
  });

  if (options?.interactive !== false) {
    map.on("mousemove", (e) => {
      const hit =
        stopFeaturesAt(map, e.point).length > 0 ||
        lineHit(e.point).length > 0;
      map.getCanvas().style.cursor = hit ? "pointer" : "";
    });
  }

  if (options?.onMoveEnd) {
    map.on("moveend", () => options.onMoveEnd!());
  }

  // Route layers exist from the initial style; later basemap loads make isStyleLoaded()
  // false again, so gate only on the first load.
  let loaded = false;
  const pending: (() => void)[] = [];
  map.once("load", () => {
    loaded = true;
    for (const fn of pending.splice(0)) fn();
  });
  const whenStyleReady = (fn: () => void) => {
    if (loaded) fn();
    else pending.push(fn);
  };

  const setLineColors = (muted: boolean) => {
    mutedState = muted;
    map.setPaintProperty(NETWORK_LINE_BASE_LAYER, "line-color", lineColor(muted));
    map.setPaintProperty(OVERLAP_SOLID_LAYER, "line-color", lineColor(muted, 0));
    map.setPaintProperty(OVERLAP_DASH_BASE_LAYER, "line-color", lineColor(muted, 0));
    for (let n = 2; n <= MAX_STRIPES; n++) {
      for (let k = 1; k < n; k++) {
        map.setPaintProperty(overlapDashLayer(n, k), "line-color", lineColor(muted, k));
      }
      for (let k = 0; k < n; k++) {
        map.setPaintProperty(overlapBundleLayer(n, k), "line-color", lineColor(muted, k));
      }
    }
  };

  const applySelection = () => {
    const route = selectedRoute ?? NO_ROUTE;
    map.setFilter(NETWORK_LINE_CASING_LAYER, routeFilter(route));
    map.setFilter(NETWORK_LINE_HIGHLIGHT_LAYER, routeFilter(route));
    map.setFilter(NETWORK_STOP_SELECTED_LAYER, stopServesRoute(route));
    const muted = selectedRoute !== null;
    if (muted !== mutedState) setLineColors(muted);
    container.dataset.selectedRoute = selectedRoute ?? "";
  };

  /** Colors depend on which routes are running, so the line sources are rebuilt when that changes. */
  const applyLines = () => {
    if (!payload) return;
    const isActive = activityFor(activeRoutes);
    (map.getSource(LINE_SOURCE) as GeoJSONSource | undefined)?.setData(
      styledLineFeatures(payload.lines, isActive),
    );
    (map.getSource(OVERLAP_SOURCE) as GeoJSONSource | undefined)?.setData(
      overlapStripeFeatures(segments, isActive),
    );
    (map.getSource(OVERLAP_BUNDLE_SOURCE) as GeoJSONSource | undefined)?.setData(
      overlapBundleFeatures(segments, isActive),
    );
    (map.getSource(OVERLAP_HIT_SOURCE) as GeoJSONSource | undefined)?.setData(
      overlapHitFeatures(segments),
    );
    container.dataset.activeRoutes = activeRoutes ? [...activeRoutes].sort().join(",") : "";
  };

  const setGeometry = (next: NetworkMapLinesPayload) => {
    whenStyleReady(() => {
      payload = next;
      segments = sharedStreetSegments(next.lines, next.overlapSets);
      applyLines();
      (map.getSource(STOP_SOURCE) as GeoJSONSource | undefined)?.setData(next.stops);
      applySelection();
    });
  };

  const setSelectedRoute = (route: string | null) => {
    selectedRoute = route;
    whenStyleReady(applySelection);
  };

  const setActiveRoutes = (routes: ReadonlySet<string> | null) => {
    activeRoutes = routes;
    whenStyleReady(applyLines);
  };

  const destroy = () => {
    destroyed = true;
    map.remove();
  };

  return { map, setGeometry, setSelectedRoute, setActiveRoutes, destroy };
}

/** For e2e: fire a stop pick at geographic coordinates (zoom ≥ 13). */
export function pickNetworkStopAt(
  map: MlMap,
  lat: number,
  lon: number,
  onPick: (key: string) => void,
): boolean {
  map.setCenter([lon, lat], { duration: 0 });
  if (map.getZoom() < 11) map.setZoom(11, { duration: 0 });
  map.triggerRepaint();
  const pt = map.project([lon, lat]);
  const feats = stopFeaturesAt(map, pt as maplibregl.Point);
  const key = feats[0]?.properties?.key;
  if (typeof key === "string") {
    onPick(key);
    return true;
  }
  return false;
}
