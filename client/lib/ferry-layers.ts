import type {
  GeoJSONSource,
  Map as MlMap,
  MapGeoJSONFeature,
  PointLike,
} from "maplibre-gl";
import {
  NYCFERRY_AGENCY_ID,
  NYCFERRY_TERMINALS,
  SIFERRY_AGENCY_ID,
  SIFERRY_TERMINALS,
  ferryRouteColor,
  nycferryEnabled,
  siferryEnabled,
} from "@config/multimodal-hubs";
import type { FerryVehicle } from "./ferry-schedule";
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

export const NYCFERRY_ROUTE_SOURCE = "nycferry-route";
export const NYCFERRY_LANDING_SOURCE = "nycferry-landings";
export const NYCFERRY_VESSEL_SOURCE = "nycferry-vessels";
export const NYCFERRY_ROUTE_LAYER = "nycferry-route-line";
export const NYCFERRY_ROUTE_CASING_LAYER = "nycferry-route-casing";
export const NYCFERRY_LANDING_LAYER = "nycferry-landing-circles";
export const NYCFERRY_LANDING_HIT_LAYER = "nycferry-landing-hit";
export const NYCFERRY_LANDING_LABEL_LAYER = "nycferry-landing-labels";
export const NYCFERRY_VESSEL_LAYER = "nycferry-vessel-circles";
export const NYCFERRY_VESSEL_HIT_LAYER = "nycferry-vessel-hit";

const SIFERRY_LAYERS = [
  FERRY_ROUTE_CASING_LAYER,
  FERRY_ROUTE_LAYER,
  FERRY_TERMINAL_LAYER,
  FERRY_TERMINAL_HIT_LAYER,
  FERRY_TERMINAL_LABEL_LAYER,
] as const;

const NYCFERRY_LAYERS = [
  NYCFERRY_ROUTE_CASING_LAYER,
  NYCFERRY_ROUTE_LAYER,
  NYCFERRY_LANDING_LAYER,
  NYCFERRY_LANDING_HIT_LAYER,
  NYCFERRY_LANDING_LABEL_LAYER,
  NYCFERRY_VESSEL_LAYER,
  NYCFERRY_VESSEL_HIT_LAYER,
] as const;

const FERRY_HIT_LAYERS = [FERRY_TERMINAL_HIT_LAYER, NYCFERRY_LANDING_HIT_LAYER] as const;

type LatLonPair = [number, number];

type FerryLayerSpec = {
  agencyId: string;
  routeSource: string;
  landingSource: string;
  routeLayer: string;
  casingLayer: string;
  landingLayer: string;
  hitLayer: string;
  labelLayer: string;
  fallbackLandings: typeof SIFERRY_TERMINALS;
  fallbackLine?: LatLonPair[];
  dashed: boolean;
};

const SIFERRY_SPEC: FerryLayerSpec = {
  agencyId: SIFERRY_AGENCY_ID,
  routeSource: FERRY_ROUTE_SOURCE,
  landingSource: FERRY_TERMINAL_SOURCE,
  routeLayer: FERRY_ROUTE_LAYER,
  casingLayer: FERRY_ROUTE_CASING_LAYER,
  landingLayer: FERRY_TERMINAL_LAYER,
  hitLayer: FERRY_TERMINAL_HIT_LAYER,
  labelLayer: FERRY_TERMINAL_LABEL_LAYER,
  fallbackLandings: SIFERRY_TERMINALS,
  fallbackLine: SIFERRY_TERMINALS.map((t) => [t.lon, t.lat]),
  dashed: true,
};

const NYCFERRY_SPEC: FerryLayerSpec = {
  agencyId: NYCFERRY_AGENCY_ID,
  routeSource: NYCFERRY_ROUTE_SOURCE,
  landingSource: NYCFERRY_LANDING_SOURCE,
  routeLayer: NYCFERRY_ROUTE_LAYER,
  casingLayer: NYCFERRY_ROUTE_CASING_LAYER,
  landingLayer: NYCFERRY_LANDING_LAYER,
  hitLayer: NYCFERRY_LANDING_HIT_LAYER,
  labelLayer: NYCFERRY_LANDING_LABEL_LAYER,
  fallbackLandings: NYCFERRY_TERMINALS,
  dashed: true,
};

/** SI Ferry route as [lon, lat] points. */
export function siferryLine(geo: GtfsGeoBundle | null): LatLonPair[] {
  const raw = geo?.agencies?.[SIFERRY_AGENCY_ID]?.lines?.SIF;
  if (raw?.length) return raw.map(([lat, lon]) => [lon, lat]);
  return SIFERRY_TERMINALS.map((t) => [t.lon, t.lat]);
}

function linesFromGeo(
  spec: FerryLayerSpec,
  geo: GtfsGeoBundle | null,
): GeoJSON.FeatureCollection {
  const lines = geo?.agencies?.[spec.agencyId]?.lines ?? {};
  const features: GeoJSON.Feature[] = [];
  for (const [routeId, raw] of Object.entries(lines)) {
    if (!raw?.length) continue;
    features.push({
      type: "Feature",
      properties: { route: routeId, color: ferryRouteColor(routeId) },
      geometry: {
        type: "LineString",
        coordinates: raw.map(([lat, lon]) => [lon, lat]),
      },
    });
  }
  if (features.length === 0 && spec.fallbackLine?.length) {
    features.push({
      type: "Feature",
      properties: { route: "SIF", color: ferryRouteColor("SIF") },
      geometry: { type: "LineString", coordinates: spec.fallbackLine },
    });
  }
  return { type: "FeatureCollection", features };
}

function landingsFromGeo(
  spec: FerryLayerSpec,
  geo: GtfsGeoBundle | null,
): GeoJSON.FeatureCollection {
  const stops = geo?.agencies?.[spec.agencyId]?.stops;
  return {
    type: "FeatureCollection",
    features: spec.fallbackLandings.map((landing) => {
      const fromGeo = stops?.[landing.stopId];
      return {
        type: "Feature" as const,
        properties: {
          stopId: landing.stopId,
          name: landing.shortName,
          color: ferryRouteColor(spec.agencyId === SIFERRY_AGENCY_ID ? "SIF" : "SG"),
        },
        geometry: {
          type: "Point" as const,
          coordinates: [fromGeo?.lon ?? landing.lon, fromGeo?.lat ?? landing.lat],
        },
      };
    }),
  };
}

function vesselCollection(vehicles: readonly FerryVehicle[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: vehicles.map((vehicle) => ({
      type: "Feature" as const,
      properties: {
        vehicleId: vehicle.vehicleId ?? "",
        tripId: vehicle.tripId ?? "",
        routeId: vehicle.routeId ?? "",
        label: vehicle.label ?? vehicle.routeId ?? "Boat",
        color: ferryRouteColor(vehicle.routeId),
      },
      geometry: {
        type: "Point" as const,
        coordinates: [vehicle.lon, vehicle.lat],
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

function ensureFerryLayers(map: MlMap, spec: FerryLayerSpec, geo: GtfsGeoBundle | null): void {
  if (!map.getSource(spec.routeSource)) {
    map.addSource(spec.routeSource, { type: "geojson", data: linesFromGeo(spec, geo) });
  }
  if (!map.getSource(spec.landingSource)) {
    map.addSource(spec.landingSource, {
      type: "geojson",
      data: landingsFromGeo(spec, geo),
    });
  }
  const before = map.getLayer(NETWORK_LINE_BASE_LAYER) ? NETWORK_LINE_BASE_LAYER : undefined;
  if (!map.getLayer(spec.casingLayer)) {
    map.addLayer(
      {
        id: spec.casingLayer,
        type: "line",
        source: spec.routeSource,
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
  if (!map.getLayer(spec.routeLayer)) {
    map.addLayer(
      {
        id: spec.routeLayer,
        type: "line",
        source: spec.routeSource,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2.6,
          "line-dasharray": spec.dashed ? [1.4, 1.6] : [1, 0],
          "line-opacity": 0.95,
        },
      },
      before,
    );
  }
  if (!map.getLayer(spec.landingLayer)) {
    map.addLayer({
      id: spec.landingLayer,
      type: "circle",
      source: spec.landingSource,
      paint: {
        "circle-radius": 7,
        "circle-color": ["get", "color"],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
  }
  if (!map.getLayer(spec.hitLayer)) {
    map.addLayer({
      id: spec.hitLayer,
      type: "circle",
      source: spec.landingSource,
      paint: {
        "circle-radius": 18,
        "circle-color": "#000000",
        "circle-opacity": 0.001,
      },
    });
  }
  if (!map.getLayer(spec.labelLayer)) {
    map.addLayer({
      id: spec.labelLayer,
      type: "symbol",
      source: spec.landingSource,
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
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

function ensureVesselLayers(map: MlMap): void {
  if (!map.getSource(NYCFERRY_VESSEL_SOURCE)) {
    map.addSource(NYCFERRY_VESSEL_SOURCE, {
      type: "geojson",
      data: vesselCollection([]),
    });
    lastVehiclesByMap.delete(map);
  }
  if (!map.getLayer(NYCFERRY_VESSEL_LAYER)) {
    map.addLayer({
      id: NYCFERRY_VESSEL_LAYER,
      type: "circle",
      source: NYCFERRY_VESSEL_SOURCE,
      paint: {
        "circle-radius": 6,
        "circle-color": ["get", "color"],
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
      },
    });
  }
  if (!map.getLayer(NYCFERRY_VESSEL_HIT_LAYER)) {
    map.addLayer({
      id: NYCFERRY_VESSEL_HIT_LAYER,
      type: "circle",
      source: NYCFERRY_VESSEL_SOURCE,
      paint: {
        "circle-radius": 16,
        "circle-color": "#000000",
        "circle-opacity": 0.001,
      },
    });
  }
}

const lastGeoByMap = new WeakMap<MlMap, GtfsGeoBundle | null | undefined>();
const lastNycGeoByMap = new WeakMap<MlMap, GtfsGeoBundle | null | undefined>();

function syncAgencyLayers(
  map: MlMap,
  spec: FerryLayerSpec,
  options: { visible: boolean; geo: GtfsGeoBundle | null; enabled: boolean },
  lastGeo: WeakMap<MlMap, GtfsGeoBundle | null | undefined>,
): boolean {
  if (!options.enabled) {
    for (const id of spec.agencyId === SIFERRY_AGENCY_ID ? SIFERRY_LAYERS : NYCFERRY_LAYERS) {
      setLayerVisible(map, id, false);
    }
    return false;
  }
  if (!map.isStyleLoaded() && !map.getSource(spec.routeSource)) {
    return Boolean(map.getLayer(spec.hitLayer));
  }
  try {
    const hadRoute = Boolean(map.getSource(spec.routeSource));
    ensureFerryLayers(map, spec, options.geo);
    if (spec.agencyId === NYCFERRY_AGENCY_ID) ensureVesselLayers(map);
    if (!hadRoute || lastGeo.get(map) !== options.geo) {
      (map.getSource(spec.routeSource) as GeoJSONSource | undefined)?.setData(
        linesFromGeo(spec, options.geo),
      );
      (map.getSource(spec.landingSource) as GeoJSONSource | undefined)?.setData(
        landingsFromGeo(spec, options.geo),
      );
      lastGeo.set(map, options.geo);
    }
    const layers = spec.agencyId === SIFERRY_AGENCY_ID ? SIFERRY_LAYERS : NYCFERRY_LAYERS;
    for (const id of layers) setLayerVisible(map, id, options.visible);
    return Boolean(map.getLayer(spec.hitLayer));
  } catch {
    return Boolean(map.getLayer(spec.hitLayer));
  }
}

/** True when the ferry sources and terminal hit layer are on the map. */
export function siferryLayersReady(map: MlMap): boolean {
  return Boolean(map.getLayer(FERRY_TERMINAL_HIT_LAYER));
}

export function nycferryLayersReady(map: MlMap): boolean {
  return Boolean(map.getLayer(NYCFERRY_LANDING_HIT_LAYER));
}

export function syncSiferryLayers(
  map: MlMap,
  options: { visible: boolean; geo: GtfsGeoBundle | null },
): boolean {
  const ready = syncAgencyLayers(
    map,
    SIFERRY_SPEC,
    { ...options, enabled: siferryEnabled() },
    lastGeoByMap,
  );
  setOsmFerryVisible(map, !(siferryEnabled() && options.visible));
  return ready;
}

export function syncNycferryLayers(
  map: MlMap,
  options: { visible: boolean; geo: GtfsGeoBundle | null },
): boolean {
  return syncAgencyLayers(
    map,
    NYCFERRY_SPEC,
    { ...options, enabled: nycferryEnabled() },
    lastNycGeoByMap,
  );
}

export function setSiferryVisible(map: MlMap, visible: boolean): void {
  for (const id of SIFERRY_LAYERS) setLayerVisible(map, id, visible);
  setOsmFerryVisible(map, !visible);
}

export function setNycferryVisible(map: MlMap, visible: boolean): void {
  for (const id of NYCFERRY_LAYERS) setLayerVisible(map, id, visible);
}

const lastVehiclesByMap = new WeakMap<MlMap, string>();

export function setNycferryVehicles(map: MlMap, vehicles: readonly FerryVehicle[]): void {
  if (!map.getSource(NYCFERRY_VESSEL_SOURCE)) {
    lastVehiclesByMap.delete(map);
    return;
  }
  const key = vehicles
    .map((vehicle) => `${vehicle.vehicleId ?? ""}:${vehicle.tripId ?? ""}:${vehicle.lat}:${vehicle.lon}`)
    .join("|");
  if (lastVehiclesByMap.get(map) === key) return;
  lastVehiclesByMap.set(map, key);
  (map.getSource(NYCFERRY_VESSEL_SOURCE) as GeoJSONSource).setData(vesselCollection(vehicles));
}

function queryHit(
  map: MlMap,
  point: { x: number; y: number },
  layers: readonly string[],
): MapGeoJSONFeature | null {
  const present = layers.filter(
    (id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none",
  );
  if (!present.length) return null;
  const pad = 18;
  const box: [PointLike, PointLike] = [
    [point.x - pad, point.y - pad],
    [point.x + pad, point.y + pad],
  ];
  const feats = map.queryRenderedFeatures(box, { layers: present });
  return (feats[0] as MapGeoJSONFeature | undefined) ?? null;
}

export function ferryTerminalAt(
  map: MlMap,
  point: { x: number; y: number },
): string | null {
  const feat = queryHit(map, point, FERRY_HIT_LAYERS);
  const stopId = feat?.properties?.stopId;
  return typeof stopId === "string" ? stopId : null;
}

export function ferryVehicleAt(
  map: MlMap,
  point: { x: number; y: number },
): string | null {
  const feat = queryHit(map, point, [NYCFERRY_VESSEL_HIT_LAYER]);
  const vehicleId = feat?.properties?.vehicleId;
  const tripId = feat?.properties?.tripId;
  if (typeof vehicleId === "string" && vehicleId) return vehicleId;
  if (typeof tripId === "string" && tripId) return tripId;
  return null;
}
