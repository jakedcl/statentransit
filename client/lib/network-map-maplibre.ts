import maplibregl, { type GeoJSONSource, type Map as MlMap } from "maplibre-gl";
import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MAX_BOUNDS } from "@config/network-map";
import { ensureMaplibreCss } from "./maplibre-css";
import {
  applyNetworkRouteVisibility,
  baseLineLayerFilters,
  DEFAULT_NETWORK_ROUTE_VISIBILITY,
  type NetworkRouteVisibility,
} from "./network-map-visibility";
import { chevronSdfImageData } from "./network-map-chevron-icons";
import type { RouteDirectionShapes } from "./bus-route-bearing";
import type { NetworkMapLinesPayload } from "./types";

const ESRI_BASE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";

const LINE_SOURCE = "network-lines";
const STOP_SOURCE = "network-stops";

export type NetworkMaplibreHandle = {
  map: MlMap;
  setGeometry: (lines: NetworkMapLinesPayload) => void;
  setRouteVisibility: (visibility: NetworkRouteVisibility) => void;
  setHiddenRoutes: (hidden: Set<string>) => void;
  setStopsLayerVisible: (visible: boolean) => void;
  destroy: () => void;
};

export type CreateNetworkMaplibreOptions = {
  interactive?: boolean;
  attributionControl?: boolean;
  navigationControl?: boolean;
  onStopKeyPick?: (key: string) => void;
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

export function createNetworkMaplibre(
  container: HTMLElement,
  options?: CreateNetworkMaplibreOptions,
): NetworkMaplibreHandle {
  ensureMaplibreCss();

  const [[latMin, lonMin], [latMax, lonMax]] = NETWORK_MAP_INITIAL_BOUNDS;
  const center: [number, number] = [(lonMin + lonMax) / 2, (latMin + latMax) / 2];

  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      sources: {
        "esri-base": {
          type: "raster",
          tiles: [ESRI_BASE],
          tileSize: 256,
          maxzoom: 16,
          attribution: "Tiles © Esri",
        },
        "esri-labels": {
          type: "raster",
          tiles: [ESRI_LABELS],
          tileSize: 256,
          maxzoom: 16,
        },
        [LINE_SOURCE]: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
        [STOP_SOURCE]: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
      },
      layers: [
        { id: "esri-base", type: "raster", source: "esri-base" },
        { id: "esri-labels", type: "raster", source: "esri-labels" },
        {
          id: "network-line-solid",
          type: "line",
          source: LINE_SOURCE,
          filter: baseLineLayerFilters()["network-line-solid"],
          paint: {
            "line-color": ["get", "color"],
            "line-width": 4,
            "line-opacity": 0.92,
          },
        },
        {
          id: "network-line-shared",
          type: "line",
          source: LINE_SOURCE,
          filter: baseLineLayerFilters()["network-line-shared"],
          paint: {
            "line-color": ["get", "color"],
            "line-width": 5,
            "line-opacity": 0.95,
            "line-dasharray": [
              "case",
              ["has", "dasharray"],
              ["get", "dasharray"],
              ["literal", [12, 3]],
            ],
          },
          layout: { "line-cap": "butt" },
        },
        {
          id: "network-stop-circles",
          type: "circle",
          source: STOP_SOURCE,
          minzoom: 13,
          paint: {
            "circle-radius": ["case", ["==", ["get", "dropOff"], 1], 3, 4],
            "circle-color": "#ffffff",
            "circle-stroke-color": "#0039a6",
            "circle-stroke-width": 1.5,
          },
        },
      ],
    },
    center,
    zoom: 11,
    minZoom: 9,
    maxBounds: maxBounds(),
    interactive: options?.interactive !== false,
    attributionControl: options?.attributionControl === false ? false : {},
    fadeDuration: 0,
  });

  map.on("load", () => {
    if (!map.hasImage("network-chevron")) {
      map.addImage("network-chevron", chevronSdfImageData("oneway"), {
        sdf: true,
      });
    }
    if (!map.hasImage("network-chevron-bi")) {
      map.addImage("network-chevron-bi", chevronSdfImageData("twoway"), {
        sdf: true,
      });
    }
    const chevronLayout = {
      "symbol-placement": "line" as const,
      "symbol-spacing": 175,
      "icon-size": 0.62,
      "icon-allow-overlap": false,
      "icon-ignore-placement": false,
      "icon-rotation-alignment": "map" as const,
      "icon-keep-upright": false,
    };
    if (!map.getLayer("network-chevrons")) {
      map.addLayer({
        id: "network-chevrons",
        type: "symbol",
        source: LINE_SOURCE,
        minzoom: 13,
        filter: [
          "all",
          ["has", "route"],
          [
            "any",
            ["==", ["get", "kind"], "solid"],
            ["==", ["get", "bi"], 0],
          ],
        ],
        layout: {
          ...chevronLayout,
          "icon-image": "network-chevron",
        },
        paint: {
          "icon-color": ["get", "color"],
          "icon-halo-color": "#ffffff",
          "icon-halo-width": 1.2,
        },
      });
    }
    if (!map.getLayer("network-chevrons-bi")) {
      map.addLayer({
        id: "network-chevrons-bi",
        type: "symbol",
        source: LINE_SOURCE,
        minzoom: 13,
        filter: ["==", ["get", "bi"], 1],
        layout: {
          ...chevronLayout,
          "icon-image": "network-chevron-bi",
        },
        paint: {
          "icon-color": ["get", "color"],
          "icon-halo-color": "#ffffff",
          "icon-halo-width": 1.2,
        },
      });
    }
    container.dataset.mapLines = "maplibre";
    map.resize();
  });

  if (options?.navigationControl !== false && options?.interactive !== false) {
    const corner = window.matchMedia("(min-width: 1024px)").matches
      ? "top-right"
      : "top-left";
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), corner);
  }

  if (options?.onStopKeyPick) {
    map.on("click", "network-stop-circles", (e) => {
      const key = e.features?.[0]?.properties?.key;
      if (typeof key === "string") options.onStopKeyPick!(key);
    });
    map.on("mouseenter", "network-stop-circles", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "network-stop-circles", () => {
      map.getCanvas().style.cursor = "";
    });
  }

  map.on("click", (e) => {
    const feats = map.queryRenderedFeatures(e.point, {
      layers: ["network-stop-circles"],
    });
    if (feats.length > 0) return;
    options?.onMapClick?.();
  });

  if (options?.onMoveEnd) {
    map.on("moveend", () => options.onMoveEnd!());
  }

  const whenStyleReady = (fn: () => void) => {
    if (map.isStyleLoaded()) fn();
    else map.once("load", fn);
  };

  let geometryInstalled = false;
  let routeVisibility: NetworkRouteVisibility = DEFAULT_NETWORK_ROUTE_VISIBILITY;

  const syncRouteVisibility = () => {
    applyNetworkRouteVisibility(map, routeVisibility);
  };

  const setGeometry = (payload: NetworkMapLinesPayload) => {
    whenStyleReady(() => {
      const lineSrc = map.getSource(LINE_SOURCE) as GeoJSONSource | undefined;
      const stopSrc = map.getSource(STOP_SOURCE) as GeoJSONSource | undefined;
      lineSrc?.setData(payload.lines);
      stopSrc?.setData(payload.stops);
      geometryInstalled = true;
      syncRouteVisibility();
    });
  };

  const setRouteVisibility = (visibility: NetworkRouteVisibility) => {
    routeVisibility = visibility;
    if (!geometryInstalled) return;
    whenStyleReady(syncRouteVisibility);
  };

  const setHiddenRoutes = (hidden: Set<string>) => {
    setRouteVisibility({ kind: "legend", hidden });
  };

  const setStopsLayerVisible = (visible: boolean) => {
    whenStyleReady(() => {
      if (!map.getLayer("network-stop-circles")) return;
      map.setLayoutProperty(
        "network-stop-circles",
        "visibility",
        visible ? "visible" : "none",
      );
    });
  };

  const destroy = () => map.remove();

  return {
    map,
    setGeometry,
    setRouteVisibility,
    setHiddenRoutes,
    setStopsLayerVisible,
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
  if (map.getZoom() < 13) map.setZoom(13, { duration: 0 });
  map.triggerRepaint();
  const pt = map.project([lon, lat]);
  const feats = map.queryRenderedFeatures(pt, { layers: ["network-stop-circles"] });
  const key = feats[0]?.properties?.key;
  if (typeof key === "string") {
    onPick(key);
    return true;
  }
  return false;
}