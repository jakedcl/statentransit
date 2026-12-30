import maplibregl, {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MlMap,
  type PaddingOptions,
  type PointLike,
  type StyleSpecification,
  type VectorSourceSpecification,
} from "maplibre-gl";
import {
  NETWORK_MAP_INITIAL_BOUNDS,
  NETWORK_MAP_MAX_BOUNDS,
  NETWORK_MAP_MIN_ZOOM,
} from "@config/network-map";
import { legendRouteOrder } from "@config/route-palette";
import { BASEMAP_LAYERS, MAP_COLORS, basemapSources } from "./basemap-style";
import type { DeviceGpsFix } from "./device-gps";
import {
  LOCATION_RING_LAYERS,
  LOCATION_RING_SOURCES,
  LOWEST_LOCATION_RING_LAYER,
  setGpsAccuracyRing,
  setNearbyRadiusRing,
} from "./location-rings";
import { ensureMaplibreCss } from "./maplibre-css";
import {
  MAX_STRIPES,
  activityFor,
  overlapStripeFeatures,
  sharedStreetSegments,
  styledLineFeatures,
} from "./network-line-style";
import { ferryTerminalAt, ferryVehicleAt } from "./ferry-layers";
import { routeDisplayContext } from "./route-line-display";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import type { NetworkMapLinesPayload } from "./types";

/** OpenFreeMap vector tiles (OpenMapTiles schema), drawn with our own style in basemap-style.ts. */
const BASEMAP_TILES_URL = "https://tiles.openfreemap.org/planet";
const BASEMAP_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const BASEMAP_TIMEOUT_MS = 6_000;
const ESRI_BASE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";

const LINE_SOURCE = "network-lines";
/** Stretches shared by several routes, drawn as side-by-side colored lines. */
const OVERLAP_SOURCE = "network-overlaps";
const STOP_SOURCE = "network-stops";
export const NETWORK_LINE_BASE_LAYER = "network-line-base";
export const NETWORK_LINE_HIGHLIGHT_LAYER = "network-line-highlight";
const OVERLAP_SOLID_LAYER = "network-overlap-solid";
const overlapBundleLayer = (n: number, k: number) => `network-overlap-bundle-n${n}-k${k}`;
/** White edge under every line, so routes stand off the streets. */
const LINE_EDGE_LAYER = "network-line-edge";
const OVERLAP_EDGE_LAYER = "network-overlap-edge";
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
const LINE_HIT_LAYERS = [NETWORK_LINE_HIGHLIGHT_LAYER, NETWORK_LINE_BASE_LAYER];
function lineHitPaddingPx(): number {
  if (typeof window === "undefined") return 10;
  return window.matchMedia("(pointer: coarse)").matches ? 22 : 10;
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

const MAX_ZOOM = 19;

const NO_ROUTE = "";

/**
 * Color property for the current state: full route colors while nothing is highlighted,
 * muted (same hue, less saturated) while a route is. `k` picks a stripe on shared streets.
 */
const lineColor = (muted: boolean, k?: number): ExpressionSpecification =>
  ["get", k === undefined ? (muted ? "lm" : "lc") : `${muted ? "m" : "c"}${k}`];
const mutedWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 9, 1.7, 11, 2.5, 13, 3.4, 16, 5, 19, 7,
];
/** Other routes stay readable while one line is highlighted (trip or route view). */
const mutedWidthWhileSelected: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 8, 2, 10, 2.4, 13, 3, 16, 4.5, 19, 6,
];
/** One line of a bundle on a shared street (n of them sit side by side). */
const BUNDLE_STOPS: ReadonlyArray<readonly [number, number]> = [
  [9, 1.5],
  [11, 2.1],
  [13, 2.8],
  [16, 3.1],
  [19, 3.6],
];
const bundleWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], ...BUNDLE_STOPS.flat(),
] as ExpressionSpecification;
/** Offset of line `k` of `n` from the street's center line, in pixels. */
const bundleOffset = (n: number, k: number): ExpressionSpecification =>
  [
    "interpolate", ["linear"], ["zoom"],
    ...BUNDLE_STOPS.flatMap(([z, w]) => [z, (k - (n - 1) / 2) * w]),
  ] as ExpressionSpecification;

/** White edge width around lines, by zoom. */
const EDGE_STOPS: ReadonlyArray<readonly [zoom: number, line: number, bundled: number, edge: number]> = [
  [9, 1.7, 1.5, 1.7],
  [13, 3.4, 2.8, 2.4],
  [19, 7, 3.6, 4.8],
];
const lineEdgeWidth = [
  "interpolate", ["linear"], ["zoom"],
  ...EDGE_STOPS.flatMap(([z, line, , edge]) => [z, line + edge]),
] as ExpressionSpecification;
const overlapEdgeWidth = [
  "interpolate", ["linear"], ["zoom"],
  ...EDGE_STOPS.flatMap(([z, , bundled, edge]) => [z, ["+", ["*", ["get", "n"], bundled], edge]]),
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
  setSelectedRoute: (
    route: string | null,
    options?: { highlight?: boolean },
  ) => void;
  /** Routes that are running; `null` (unknown yet) draws every line in its color. */
  setActiveRoutes: (
    routes: ReadonlySet<string> | null,
    options?: {
      showInactiveLines?: boolean;
      showFavoritesOnly?: boolean;
      favoriteRoutes?: ReadonlySet<string>;
      /** The opened route: favorites mode never greys it. */
      focusRoute?: string | null;
    },
  ) => void;
  /** Ring around the search area; a null center clears it. */
  setNearbyRadius: (center: { lon: number; lat: number } | null, nearMiles: number | null) => void;
  /** Circle for how far off the GPS fix could be; null clears it. */
  setGpsAccuracy: (fix: DeviceGpsFix | null) => void;
  destroy: () => void;
};

export type CreateNetworkMaplibreOptions = {
  interactive?: boolean;
  attributionControl?: boolean;
  /** Return true when the stop was handled (opens card, etc.). */
  onStopKeyPick?: (key: string) => boolean;
  /** Ferry terminal under the tap; return true when handled. Checked before bus stops. */
  onFerryTerminalPick?: (stopId: string) => boolean;
  /** Live NYC Ferry boat under the tap; return true when handled. Checked before landings. */
  onFerryVehiclePick?: (vehicleId: string) => boolean;
  /** Routes under a tapped line (legend order); never called with an empty list. */
  onRouteLinePick?: (routes: string[], point: { x: number; y: number }) => void;
  onMapClick?: () => void;
  /**
   * Called first on every map tap with its coordinates. Return true to take the tap (e.g.
   * while picking a location on the map), so stops and lines underneath do not open.
   */
  onPointPick?: (point: { lat: number; lon: number }) => boolean;
  onMoveEnd?: () => void;
};

export function networkMapMaxBoundsLngLat(): [[number, number], [number, number]] {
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

/** Lng/lat bounds for one route's direction shapes, or null when geometry is missing. */
export function boundsForRouteShapes(
  routeId: string,
  shapes: RouteDirectionShapes | undefined,
): [[number, number], [number, number]] | null {
  const routeShapes = shapes?.[routeId];
  if (!routeShapes) return null;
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
  if (!Number.isFinite(south)) return null;
  return [
    [west, south],
    [east, north],
  ];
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
  const bounds = boundsForRouteShapes(routeId, shapes);
  if (!bounds) return false;
  map.fitBounds(bounds, { padding, maxZoom, duration });
  return true;
}

export function recordMapView(host: HTMLElement, map: MlMap) {
  const c = map.getCenter();
  host.dataset.mapLat = String(c.lat);
  host.dataset.mapLon = String(c.lng);
  host.dataset.mapZoom = String(Math.round(map.getZoom() * 10) / 10);
}

let basemapTilesPromise: Promise<VectorSourceSpecification | null> | null = null;

/** The tile service's description of itself; null when it is down, so the Esri raster steps in. */
function loadBasemapTiles(): Promise<VectorSourceSpecification | null> {
  basemapTilesPromise ??= (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), BASEMAP_TIMEOUT_MS);
    try {
      const res = await fetch(BASEMAP_TILES_URL, { signal: ctrl.signal });
      if (!res.ok) return null;
      const { tiles, minzoom, maxzoom, bounds, attribution } =
        (await res.json()) as Omit<VectorSourceSpecification, "type">;
      if (!tiles?.length) return null;
      return {
        type: "vector" as const,
        tiles,
        ...(minzoom !== undefined && { minzoom }),
        ...(maxzoom !== undefined && { maxzoom }),
        ...(bounds && { bounds }),
        ...(attribution && { attribution }),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  return basemapTilesPromise.then((tiles) => {
    if (!tiles) basemapTilesPromise = null;
    return tiles;
  });
}

/** Basemap fills go under the location rings and route lines; its labels sit between faded and highlighted lines. */
function installVectorBasemap(map: MlMap, tiles: VectorSourceSpecification) {
  for (const [id, source] of Object.entries(basemapSources(tiles))) {
    if (!map.getSource(id)) map.addSource(id, source);
  }
  for (const layer of BASEMAP_LAYERS) {
    if (map.getLayer(layer.id)) continue;
    map.addLayer(layer, layer.type === "symbol" ? NETWORK_LINE_CASING_LAYER : LOWEST_LOCATION_RING_LAYER);
  }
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
  map.addLayer({ id: "esri-base", type: "raster", source: "esri-base" }, LOWEST_LOCATION_RING_LAYER);
  map.addLayer(
    { id: "esri-labels", type: "raster", source: "esri-labels" },
    NETWORK_LINE_CASING_LAYER,
  );
}

/** One offset line per color on shared streets. */
function overlapBundleLayers(): LayerSpecification[] {
  const layers: LayerSpecification[] = [];
  for (let n = 2; n <= MAX_STRIPES; n++) {
    for (let k = 0; k < n; k++) {
      layers.push({
        id: overlapBundleLayer(n, k),
        type: "line",
        source: OVERLAP_SOURCE,
        filter: ["==", ["get", "n"], n],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": lineColor(false, k),
          "line-width": bundleWidth,
          "line-offset": bundleOffset(n, k),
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
      ...LOCATION_RING_SOURCES,
      [LINE_SOURCE]: { type: "geojson", data: empty },
      [OVERLAP_SOURCE]: { type: "geojson", data: empty },
      [STOP_SOURCE]: { type: "geojson", data: empty },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": MAP_COLORS.land } },
      ...LOCATION_RING_LAYERS,
      {
        id: LINE_EDGE_LAYER,
        type: "line",
        source: LINE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#ffffff", "line-width": lineEdgeWidth },
      },
      {
        id: OVERLAP_EDGE_LAYER,
        type: "line",
        source: OVERLAP_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#ffffff", "line-width": overlapEdgeWidth },
      },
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
        paint: { "line-color": lineColor(false, 0), "line-width": mutedWidth },
      },
      ...overlapBundleLayers(),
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
          "circle-radius": 3.5,
          // White: get on here. Gray: get off here.
          "circle-color": ["case", ["==", ["get", "dropOff"], 1], "#5b6675", "#ffffff"],
          "circle-stroke-color": ["case", ["==", ["get", "dropOff"], 1], "#ffffff", "#7d8797"],
          "circle-stroke-width": ["case", ["==", ["get", "dropOff"], 1], 1.5, 1.25],
          // Favorites mode: stops only non-favorite lines board at fade back.
          "circle-opacity": ["case", ["==", ["get", "muted"], 1], 0.4, 1],
          "circle-stroke-opacity": ["case", ["==", ["get", "muted"], 1], 0.35, 1],
        },
      },
      {
        id: NETWORK_STOP_SELECTED_LAYER,
        type: "circle",
        source: STOP_SOURCE,
        minzoom: 11,
        filter: stopServesRoute(NO_ROUTE),
        paint: {
          "circle-radius": 4.5,
          "circle-color": ["case", ["==", ["get", "dropOff"], 1], "#5b6675", "#ffffff"],
          // Solid blue ring: get on here. Gray fill: get off here.
          "circle-stroke-color": ["case", ["==", ["get", "dropOff"], 1], "#5b6675", "#1f5fbf"],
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

const MAP_DESKTOP_QUERY = "(min-width: 1024px)";

/**
 * MapLibre opens its compact attribution whenever it (re)builds it — on load, on style data,
 * on resize — so a one-shot collapse races it and sometimes leaves the credits covering the
 * map. Watch the element instead: any time MapLibre expands it without a tap on the (i),
 * fold it back. A tap is MapLibre's own toggle, so the state after the tap is the user's.
 */
function attachMobileAttributionCollapse(map: MlMap) {
  const isDesktop = () =>
    typeof window !== "undefined" && window.matchMedia(MAP_DESKTOP_QUERY).matches;

  const el = map
    .getContainer()
    .querySelector<HTMLDetailsElement>("details.maplibregl-ctrl-attrib");
  if (!el) return;

  let userExpanded = false;
  let tapping = false;

  const collapseIfAllowed = () => {
    if (isDesktop() || userExpanded) return;
    if (!el.classList.contains("maplibregl-compact")) return;
    if (!el.classList.contains("maplibregl-compact-show") && !el.hasAttribute("open")) return;
    el.classList.remove("maplibregl-compact-show");
    el.removeAttribute("open");
  };

  // Capture runs before MapLibre's toggle on the button; the observer callback below then sees
  // the toggled class while `tapping` is still set and records it as the user's choice.
  map.getContainer().addEventListener(
    "click",
    (e) => {
      if (!(e.target as Element).closest(".maplibregl-ctrl-attrib-button")) return;
      if (isDesktop()) return;
      tapping = true;
      setTimeout(() => {
        tapping = false;
      }, 0);
    },
    true,
  );

  new MutationObserver(() => {
    if (tapping) {
      userExpanded = el.classList.contains("maplibregl-compact-show");
      return;
    }
    collapseIfAllowed();
  }).observe(el, { attributes: true, attributeFilter: ["class", "open"] });

  collapseIfAllowed();
  map.on("load", collapseIfAllowed);
  map.on("resize", collapseIfAllowed);
}

const MAX_MAP_PIXEL_RATIO = 2;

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
    zoom: 10.4,
    minZoom: NETWORK_MAP_MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    maxBounds: networkMapMaxBoundsLngLat(),
    interactive: options?.interactive !== false,
    attributionControl: options?.attributionControl === false ? false : { compact: true },
    fadeDuration: 0,
    // 3x phones would draw 2.25 times the pixels of 2x for no visible gain, and drop frames.
    pixelRatio: Math.min(window.devicePixelRatio || 1, MAX_MAP_PIXEL_RATIO),
  });

  attachMobileAttributionCollapse(map);

  let destroyed = false;
  let selectedRoute: string | null = null;
  let highlightSelectedRoute = true;
  let payload: NetworkMapLinesPayload | null = null;
  let segments: ReturnType<typeof sharedStreetSegments> = [];
  let activeRoutes: ReadonlySet<string> | null = null;
  let showInactiveLines = false;
  let showFavoritesOnly = false;
  let favoriteRoutes: ReadonlySet<string> = new Set();
  let focusRoute: string | null = null;
  let mutedState = false;

  map.on("load", () => {
    container.dataset.mapLines = "maplibre";
    map.resize();
    void loadBasemapTiles().then((tiles) => {
      if (destroyed) return;
      if (tiles) installVectorBasemap(map, tiles);
      else installRasterBasemap(map);
      container.dataset.basemap = tiles ? "openfreemap" : "esri";
    });
  });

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
  const lineHit = (point: maplibregl.Point) =>
    queryAround(point, LINE_HIT_LAYERS, lineHitPx);

  map.on("click", (e) => {
    if (options?.onPointPick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng })) return;
    if (options?.onFerryVehiclePick) {
      const vehicleId = ferryVehicleAt(map, e.point);
      if (vehicleId && options.onFerryVehiclePick(vehicleId)) return;
    }
    if (options?.onFerryTerminalPick) {
      const stopId = ferryTerminalAt(map, e.point);
      if (stopId && options.onFerryTerminalPick(stopId)) return;
    }
    if (options?.onStopKeyPick) {
      for (const feat of stopFeaturesAt(map, e.point)) {
        const key = feat.properties?.key;
        if (typeof key === "string" && options.onStopKeyPick(key)) return;
      }
    }
    if (options?.onRouteLinePick) {
      const routes = new Set<string>();
      for (const f of lineHit(e.point)) {
        const r = f.properties?.route;
        if (typeof r === "string") routes.add(r);
      }
      if (routes.size) {
        options.onRouteLinePick(legendRouteOrder([...routes]), { x: e.point.x, y: e.point.y });
        return;
      }
    }
    options?.onMapClick?.();
  });

  if (options?.interactive !== false) {
    map.on("mousemove", (e) => {
      const hit =
        ferryVehicleAt(map, e.point) != null ||
        ferryTerminalAt(map, e.point) != null ||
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
    for (let n = 2; n <= MAX_STRIPES; n++) {
      for (let k = 0; k < n; k++) {
        map.setPaintProperty(overlapBundleLayer(n, k), "line-color", lineColor(muted, k));
      }
    }
  };

  const applySelection = () => {
    const route = selectedRoute ?? NO_ROUTE;
    const highlightRoute =
      selectedRoute !== null && highlightSelectedRoute ? route : NO_ROUTE;
    map.setFilter(NETWORK_LINE_CASING_LAYER, routeFilter(highlightRoute));
    map.setFilter(NETWORK_LINE_HIGHLIGHT_LAYER, routeFilter(highlightRoute));
    map.setFilter(NETWORK_STOP_SELECTED_LAYER, stopServesRoute(route));
    const muted = selectedRoute !== null;
    if (muted !== mutedState) setLineColors(muted);
    map.setPaintProperty(
      NETWORK_LINE_BASE_LAYER,
      "line-width",
      muted ? mutedWidthWhileSelected : mutedWidth,
    );
    map.setPaintProperty(
      OVERLAP_SOLID_LAYER,
      "line-width",
      muted ? mutedWidthWhileSelected : mutedWidth,
    );
    map.setPaintProperty(
      NETWORK_LINE_BASE_LAYER,
      "line-opacity",
      muted ? 0.92 : 1,
    );
    container.dataset.selectedRoute = selectedRoute ?? "";
  };

  /** Colors depend on which routes are running, so the line sources are rebuilt when that changes. */
  const applyLines = () => {
    if (!payload) return;
    const isActive = activityFor(activeRoutes);
    const display = routeDisplayContext(
      activeRoutes,
      showInactiveLines,
      showFavoritesOnly,
      favoriteRoutes,
      focusRoute,
    );
    (map.getSource(LINE_SOURCE) as GeoJSONSource | undefined)?.setData(
      styledLineFeatures(payload.lines, isActive, display),
    );
    (map.getSource(OVERLAP_SOURCE) as GeoJSONSource | undefined)?.setData(
      overlapStripeFeatures(segments, display),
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

  const setSelectedRoute = (
    route: string | null,
    options?: { highlight?: boolean },
  ) => {
    selectedRoute = route;
    if (options && typeof options.highlight === "boolean") {
      highlightSelectedRoute = options.highlight;
    } else if (route === null) {
      highlightSelectedRoute = true;
    }
    whenStyleReady(applySelection);
  };

  const setActiveRoutes = (
    routes: ReadonlySet<string> | null,
    options?: {
      showInactiveLines?: boolean;
      showFavoritesOnly?: boolean;
      favoriteRoutes?: ReadonlySet<string>;
      focusRoute?: string | null;
    },
  ) => {
    activeRoutes = routes;
    if (options) {
      if (typeof options.showInactiveLines === "boolean") {
        showInactiveLines = options.showInactiveLines;
      }
      if (typeof options.showFavoritesOnly === "boolean") {
        showFavoritesOnly = options.showFavoritesOnly;
      }
      if (options.favoriteRoutes !== undefined) {
        favoriteRoutes = options.favoriteRoutes;
      }
      if (options.focusRoute !== undefined) {
        focusRoute = options.focusRoute;
      }
    }
    whenStyleReady(applyLines);
  };

  const setNearbyRadius: NetworkMaplibreHandle["setNearbyRadius"] = (center, nearMiles) =>
    whenStyleReady(() => setNearbyRadiusRing(map, center, nearMiles));

  const setGpsAccuracy: NetworkMaplibreHandle["setGpsAccuracy"] = (fix) =>
    whenStyleReady(() => setGpsAccuracyRing(map, fix));

  const destroy = () => {
    destroyed = true;
    map.remove();
  };

  return {
    map,
    setGeometry,
    setSelectedRoute,
    setActiveRoutes,
    setNearbyRadius,
    setGpsAccuracy,
    destroy,
  };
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
