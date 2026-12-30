import type {
  GeoJSONSource,
  Map as MlMap,
  MapGeoJSONFeature,
  PointLike,
} from "maplibre-gl";
import {
  SIFERRY_AGENCY_ID,
  SIFERRY_ROUTE_COLOR,
  SIFERRY_TERMINALS,
  siferryEnabled,
} from "@config/multimodal-hubs";
import type { GtfsGeoBundle } from "./types";

/** Same id as `NETWORK_LINE_BASE_LAYER`; kept local so maplibre setup can import this file. */
const NETWORK_LINE_BASE_LAYER = "network-line-base";

export const FERRY_ROUTE_SOURCE = "siferry-route";
export const FERRY_TERMINAL_SOURCE = "siferry-terminals";
export const FERRY_ROUTE_LAYER = "siferry-route-line";
export const FERRY_ROUTE_CASING_LAYER = "siferry-route-casing";
export const FERRY_TERMINAL_LAYER = "siferry-terminal-circles";
export const FERRY_TERMINAL_HIT_LAYER = "siferry-terminal-hit";
export const FERRY_TERMINAL_LABEL_LAYER = "siferry-terminal-labels";
export const OSM_FERRY_LAYER = "staten-island-ferry";

const FERRY_LAYERS = [
  FERRY_ROUTE_CASING_LAYER,
  FERRY_ROUTE_LAYER,
  FERRY_TERMINAL_LAYER,
  FERRY_TERMINAL_HIT_LAYER,
  FERRY_TERMINAL_LABEL_LAYER,
] as const;

type LatLonPair = [number, number];

function lineFromGeo(geo: GtfsGeoBundle | null): LatLonPair[] {
  const raw = geo?.agencies?.[SIFERRY_AGENCY_ID]?.lines?.SIF;
  if (raw?.length) {
    return raw.map(([lat, lon]) => [lon, lat]);
  }
  return SIFERRY_TERMINALS.map((t) => [t.lon, t.lat]);
}

function terminalsFromGeo(geo: GtfsGeoBundle | null) {
  const stops = geo?.agencies?.[SIFERRY_AGENCY_ID]?.stops;
  return SIFERRY_TERMINALS.map((terminal) => {
    const fromGeo = stops?.[terminal.stopId];
    return {
      ...terminal,
      lat: fromGeo?.lat ?? terminal.lat,
      lon: fromGeo?.lon ?? terminal.lon,
      name: fromGeo?.name ?? terminal.name,
    };
  });
}

function routeCollection(geo: GtfsGeoBundle | null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { route: "SIF" },
        geometry: { type: "LineString", coordinates: lineFromGeo(geo) },
      },
    ],
  };
}

function terminalCollection(geo: GtfsGeoBundle | null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: terminalsFromGeo(geo).map((terminal) => ({
      type: "Feature" as const,
      properties: {
        stopId: terminal.stopId,
        name: terminal.shortName,
      },
      geometry: {
        type: "Point" as const,
        coordinates: [terminal.lon, terminal.lat],
      },
    })),
  };
}

function setLayerVisible(map: MlMap, id: string, visible: boolean): void {
  if (!map.getLayer(id)) return;
  const next = visible ? "visible" : "none";
  if (map.getLayoutProperty(id, "visibility") === next) return;
  map.setLayoutProperty(id, "visibility", next);
}

function setOsmFerryVisible(map: MlMap, visible: boolean): void {
  setLayerVisible(map, OSM_FERRY_LAYER, visible);
}

function ensureLayers(map: MlMap, geo: GtfsGeoBundle | null): void {
  if (!map.getSource(FERRY_ROUTE_SOURCE)) {
    map.addSource(FERRY_ROUTE_SOURCE, { type: "geojson", data: routeCollection(geo) });
  }
  if (!map.getSource(FERRY_TERMINAL_SOURCE)) {
    map.addSource(FERRY_TERMINAL_SOURCE, {
      type: "geojson",
      data: terminalCollection(geo),
    });
  }
  const before = map.getLayer(NETWORK_LINE_BASE_LAYER) ? NETWORK_LINE_BASE_LAYER : undefined;
  if (!map.getLayer(FERRY_ROUTE_CASING_LAYER)) {
    map.addLayer(
      {
        id: FERRY_ROUTE_CASING_LAYER,
        type: "line",
        source: FERRY_ROUTE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": 5,
          "line-opacity": 0.9,
        },
      },
      before,
    );
  }
  if (!map.getLayer(FERRY_ROUTE_LAYER)) {
    map.addLayer(
      {
        id: FERRY_ROUTE_LAYER,
        type: "line",
        source: FERRY_ROUTE_SOURCE,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": SIFERRY_ROUTE_COLOR,
          "line-width": 2.6,
          "line-dasharray": [1.4, 1.6],
          "line-opacity": 0.95,
        },
      },
      before,
    );
  }
  if (!map.getLayer(FERRY_TERMINAL_LAYER)) {
    map.addLayer({
      id: FERRY_TERMINAL_LAYER,
      type: "circle",
      source: FERRY_TERMINAL_SOURCE,
      paint: {
        "circle-radius": 7,
        "circle-color": SIFERRY_ROUTE_COLOR,
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
  }
  if (!map.getLayer(FERRY_TERMINAL_HIT_LAYER)) {
    map.addLayer({
      id: FERRY_TERMINAL_HIT_LAYER,
      type: "circle",
      source: FERRY_TERMINAL_SOURCE,
      paint: {
        "circle-radius": 18,
        "circle-color": "#000000",
        "circle-opacity": 0.001,
      },
    });
  }
  if (!map.getLayer(FERRY_TERMINAL_LABEL_LAYER)) {
    map.addLayer({
      id: FERRY_TERMINAL_LABEL_LAYER,
      type: "symbol",
      source: FERRY_TERMINAL_SOURCE,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        // Labels sit above the marker so they stay clear of the phone map controls.
        "text-anchor": "bottom",
        "text-offset": [0, -1.05],
        "text-padding": 4,
      },
      paint: {
        "text-color": "#0b1f3d",
        "text-halo-color": "#ffffff",
        "text-halo-width": 1.4,
      },
    });
  }
}

const lastGeoByMap = new WeakMap<MlMap, GtfsGeoBundle | null | undefined>();

/** True when the ferry sources and terminal hit layer are on the map. */
export function siferryLayersReady(map: MlMap): boolean {
  return Boolean(map.getLayer(FERRY_TERMINAL_HIT_LAYER));
}

export function syncSiferryLayers(
  map: MlMap,
  options: { visible: boolean; geo: GtfsGeoBundle | null },
): boolean {
  if (!siferryEnabled()) {
    setSiferryVisible(map, false);
    return false;
  }
  // isStyleLoaded() is often false on the first paint and after tile loads.
  // Callers retry on load/idle/styledata until the layers stick.
  if (!map.isStyleLoaded() && !map.getSource(FERRY_ROUTE_SOURCE)) {
    return siferryLayersReady(map);
  }
  try {
    const hadRoute = Boolean(map.getSource(FERRY_ROUTE_SOURCE));
    ensureLayers(map, options.geo);
    if (!hadRoute || lastGeoByMap.get(map) !== options.geo) {
      (map.getSource(FERRY_ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData(
        routeCollection(options.geo),
      );
      (map.getSource(FERRY_TERMINAL_SOURCE) as GeoJSONSource | undefined)?.setData(
        terminalCollection(options.geo),
      );
      lastGeoByMap.set(map, options.geo);
    }
    setSiferryVisible(map, options.visible);
    return siferryLayersReady(map);
  } catch {
    /* Style may still be swapping in the basemap. */
    return siferryLayersReady(map);
  }
}

export function setSiferryVisible(map: MlMap, visible: boolean): void {
  for (const id of FERRY_LAYERS) {
    setLayerVisible(map, id, visible);
  }
  // GTFS line replaces the decorative OSM ferry stroke while the ferry layer is on.
  setOsmFerryVisible(map, !visible);
}

export function ferryTerminalAt(
  map: MlMap,
  point: { x: number; y: number },
): string | null {
  if (!map.getLayer(FERRY_TERMINAL_HIT_LAYER)) return null;
  if (map.getLayoutProperty(FERRY_TERMINAL_HIT_LAYER, "visibility") === "none") {
    return null;
  }
  const pad = 18;
  const box: [PointLike, PointLike] = [
    [point.x - pad, point.y - pad],
    [point.x + pad, point.y + pad],
  ];
  const feats = map.queryRenderedFeatures(box, { layers: [FERRY_TERMINAL_HIT_LAYER] });
  const feat = feats[0] as MapGeoJSONFeature | undefined;
  const stopId = feat?.properties?.stopId;
  return typeof stopId === "string" ? stopId : null;
}
