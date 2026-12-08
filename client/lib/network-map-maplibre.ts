import maplibregl, {
  type ExpressionSpecification,
  type FilterSpecification,
  type GeoJSONSource,
  type LayerSpecification,
  type Map as MlMap,
  type PointLike,
  type SourceSpecification,
  type StyleSpecification,
} from "maplibre-gl";
import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MAX_BOUNDS } from "@config/network-map";
import { legendRouteOrder } from "@config/route-palette";
import { ensureMaplibreCss } from "./maplibre-css";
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
const STOP_SOURCE = "network-stops";
export const NETWORK_LINE_BASE_LAYER = "network-line-base";
export const NETWORK_LINE_HIGHLIGHT_LAYER = "network-line-highlight";
const NETWORK_LINE_CASING_LAYER = "network-line-highlight-casing";
export const NETWORK_STOP_LAYER = "network-stop-circles";
const NETWORK_STOP_SELECTED_LAYER = "network-stop-circles-selected";
const STOP_LAYERS = [NETWORK_STOP_LAYER, NETWORK_STOP_SELECTED_LAYER];
const LINE_HIT_LAYERS = [NETWORK_LINE_HIGHLIGHT_LAYER, NETWORK_LINE_BASE_LAYER];
const LINE_HIT_PX = 10;
const MAX_ZOOM = 19;

/** Unselected routes: one thin neutral line, opaque so shared streets don't stack darker. */
const MUTED_LINE_COLOR = "#a7b0be";
const NO_ROUTE = "";

const mutedWidth: ExpressionSpecification = [
  "interpolate", ["linear"], ["zoom"], 10, 1.25, 13, 2, 16, 3.5, 19, 5,
];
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
  destroy: () => void;
};

export type CreateNetworkMaplibreOptions = {
  interactive?: boolean;
  attributionControl?: boolean;
  navigationControl?: boolean;
  onStopKeyPick?: (key: string) => void;
  /** Routes under a tapped line (legend order); never called with an empty list. */
  onRouteLinePick?: (routes: string[]) => void;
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

export function networkMapFitBounds(map: MlMap, padding = 12, maxZoom = 13) {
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
  padding = 36,
  maxZoom = 15,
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
    { padding, maxZoom, duration: 0 },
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

function initialStyle(): StyleSpecification {
  const empty = { type: "FeatureCollection" as const, features: [] };
  return {
    version: 8,
    glyphs: BASEMAP_GLYPHS,
    sources: {
      [LINE_SOURCE]: { type: "geojson", data: empty },
      [STOP_SOURCE]: { type: "geojson", data: empty },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#f2f3f0" } },
      {
        id: NETWORK_LINE_BASE_LAYER,
        type: "line",
        source: LINE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": MUTED_LINE_COLOR, "line-width": mutedWidth },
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
    const corner = window.matchMedia("(min-width: 1024px)").matches
      ? "top-right"
      : "top-left";
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), corner);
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

  map.on("click", (e) => {
    const stopFeats = queryAround(e.point, STOP_LAYERS, 4);
    const key = stopFeats[0]?.properties?.key;
    if (options?.onStopKeyPick && typeof key === "string") {
      options.onStopKeyPick(key);
      return;
    }
    if (options?.onRouteLinePick) {
      const routes = new Set<string>();
      for (const f of queryAround(e.point, LINE_HIT_LAYERS, LINE_HIT_PX)) {
        const r = f.properties?.route;
        if (typeof r === "string") routes.add(r);
      }
      if (routes.size) {
        options.onRouteLinePick(legendRouteOrder([...routes]));
        return;
      }
    }
    options?.onMapClick?.();
  });

  if (options?.interactive !== false) {
    const hoverLayers = [...STOP_LAYERS, ...LINE_HIT_LAYERS];
    map.on("mousemove", (e) => {
      const hit = queryAround(e.point, hoverLayers, 4).length > 0;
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

  const applySelection = () => {
    const route = selectedRoute ?? NO_ROUTE;
    map.setFilter(NETWORK_LINE_CASING_LAYER, routeFilter(route));
    map.setFilter(NETWORK_LINE_HIGHLIGHT_LAYER, routeFilter(route));
    map.setFilter(NETWORK_STOP_SELECTED_LAYER, stopServesRoute(route));
    container.dataset.selectedRoute = selectedRoute ?? "";
  };

  const setGeometry = (payload: NetworkMapLinesPayload) => {
    whenStyleReady(() => {
      (map.getSource(LINE_SOURCE) as GeoJSONSource | undefined)?.setData(payload.lines);
      (map.getSource(STOP_SOURCE) as GeoJSONSource | undefined)?.setData(payload.stops);
      applySelection();
    });
  };

  const setSelectedRoute = (route: string | null) => {
    selectedRoute = route;
    whenStyleReady(applySelection);
  };

  const destroy = () => {
    destroyed = true;
    map.remove();
  };

  return { map, setGeometry, setSelectedRoute, destroy };
}

/** For e2e: fire a stop pick at geographic coordinates (zoom ≥ 13). */
export function pickNetworkStopAt(
  map: MlMap,
  lat: number,
  lon: number,
  onPick: (key: string) => void,
): boolean {
  map.setCenter([lon, lat], { duration: 0 });
  if (map.getZoom() < 13) map.setZoom(13, { duration: 0 });
  map.triggerRepaint();
  const pt = map.project([lon, lat]);
  const feats = map.queryRenderedFeatures(pt, { layers: STOP_LAYERS });
  const key = feats[0]?.properties?.key;
  if (typeof key === "string") {
    onPick(key);
    return true;
  }
  return false;
}
