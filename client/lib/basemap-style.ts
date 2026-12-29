import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSourceSpecification,
  LayerSpecification,
  SourceSpecification,
  VectorSourceSpecification,
} from "maplibre-gl";
import {
  MAP_DESTINATIONS,
  MAP_PASSING_PLACES,
  MAP_VIA_STREETS,
  type LabelAnchor,
} from "@config/map-places";
/**
 * Outlines of Staten Island and Manhattan, pushed ~80 m past the shore and simplified (the
 * water layer draws over the excess). From NYC Open Data "Borough Boundaries" (gthc-hcne).
 */
import focusLand from "./focus-land.json";

/** SimBus map colors: brand blues, with the two boroughs SIM buses serve in white. */
export const MAP_COLORS = {
  land: "#ffffff",
  /** Everywhere the buses only pass through. */
  dimLand: "#e3eaf4",
  water: "#bcd5f0",
  shore: "#8fb0dc",
  park: "#d9eed9",
  street: "#e6ebf3",
  majorStreet: "#dbe3ef",
  highway: "#ffffff",
  highwayEdge: "#c3cfe0",
  ferry: "#0039a6",
  boroughLabel: "#0039a6",
  destinationLabel: "#0b1f3d",
  placeLabel: "#4a6085",
  farLabel: "#6f80a0",
  waterLabel: "#44709f",
  halo: "#ffffff",
} as const;

const TILES = "openmaptiles";
const MASK = "simbus-dim-land";
const LABELS = "simbus-labels";
const LAST_STOPS = "simbus-last-stops";

type LabelKind = "borough" | "destination" | "passing" | "far" | "water" | "crossing";
type Label = {
  kind: LabelKind;
  name: string;
  lon: number;
  lat: number;
  rotate?: number;
  /** Higher wins when names compete for room. */
  weight?: number;
  /** Side of the text that sits on the point. */
  anchor?: LabelAnchor;
};

const MAP_LABELS: readonly Label[] = [
  // Off the south shore, along the coast: clear of the lines and buses.
  { kind: "borough", name: "STATEN ISLAND", lon: -74.082, lat: 40.543, rotate: -38 },
  { kind: "borough", name: "MANHATTAN", lon: -73.963, lat: 40.786, rotate: -54 },

  ...MAP_DESTINATIONS.map(({ name, at: [lat, lon], anchor, lastStops }) => (
    { kind: "destination" as const, name, lat, lon, anchor, weight: lastStops.length }
  )),
  ...MAP_PASSING_PLACES.map(({ name, at: [lat, lon], anchor }) => (
    { kind: "passing" as const, name, lat, lon, anchor }
  )),

  { kind: "far", name: "NEW JERSEY", lon: -74.3, lat: 40.66 },
  { kind: "far", name: "BROOKLYN", lon: -73.95, lat: 40.645 },
  { kind: "far", name: "QUEENS", lon: -73.86, lat: 40.73 },

  { kind: "water", name: "Lower New York Bay", lon: -74.02, lat: 40.525, rotate: -38 },
  { kind: "water", name: "Upper Bay", lon: -74.05, lat: 40.665, rotate: -60 },

  { kind: "crossing", name: "Goethals Bridge", lon: -74.2, lat: 40.633, anchor: "right" },
  { kind: "crossing", name: "Verrazzano Bridge", lon: -74.04, lat: 40.603, anchor: "left" },
  { kind: "crossing", name: "Outerbridge Crossing", lon: -74.252, lat: 40.525, anchor: "right" },
  { kind: "crossing", name: "Hugh L. Carey Tunnel", lon: -74.008, lat: 40.692, anchor: "left" },
  { kind: "crossing", name: "Lincoln Tunnel", lon: -74.03, lat: 40.7685, anchor: "right" },
];

const focusPolygons = [...focusLand["Staten Island"], ...focusLand.Manhattan];

/** Everything but the two boroughs: a big rectangle with their outlines cut out. */
const dimLandData: GeoJSON.Feature = {
  type: "Feature",
  properties: {},
  geometry: {
    type: "Polygon",
    coordinates: [
      [[-76, 39], [-72, 39], [-72, 42], [-76, 42], [-76, 39]],
      ...focusPolygons.map(([outline]) => outline),
    ],
  },
};

const labelData: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: MAP_LABELS.map(({ kind, name, lon, lat, rotate = 0, anchor = "center", weight = 0 }) => ({
    type: "Feature",
    properties: { kind, name, rotate, anchor, weight },
    geometry: { type: "Point", coordinates: [lon, lat] },
  })),
};

const lastStopData: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: MAP_DESTINATIONS.flatMap((d) => d.lastStops).map(([lat, lon]) => ({
    type: "Feature",
    properties: {},
    geometry: { type: "Point", coordinates: [lon, lat] },
  })),
};

const viaStreet: ExpressionSpecification = [
  "in", ["get", "name"], ["literal", Object.keys(MAP_VIA_STREETS)],
];
const viaStreetName = [
  "match", ["get", "name"], ...Object.entries(MAP_VIA_STREETS).flat(), ["get", "name"],
] as unknown as ExpressionSpecification;
/** Already written by the destination labels (the tiles spell one "Prince's Bay"). */
const destinationNames = [...MAP_DESTINATIONS.map((d) => d.name), "Prince's Bay"];
const tileName: ExpressionSpecification = ["to-string", ["coalesce", ["get", "name:en"], ["get", "name"]]];
/** Some tile names carry the borough ("Greenridge, Staten Island"); drop it. */
const placeName: ExpressionSpecification = [
  "case",
  ["in", ", Staten Island", tileName],
  ["slice", tileName, 0, ["index-of", ", Staten Island", tileName]],
  tileName,
];

const classIs = (...classes: string[]): ExpressionSpecification => [
  "match", ["get", "class"], classes, true, false,
];
const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["linear"], ["zoom"], ...stops] as ExpressionSpecification;
/** Road widths at zoom 10, 13 and 17. */
const roadWidth = (z10: number, z13: number, z17: number): ExpressionSpecification => [
  "interpolate", ["exponential", 1.4], ["zoom"], 10, z10, 13, z13, 17, z17,
];

function road(
  id: string,
  filter: FilterSpecification,
  color: string,
  width: ExpressionSpecification,
  minzoom = 0,
): LayerSpecification {
  return {
    id,
    type: "line",
    source: TILES,
    "source-layer": "transportation",
    minzoom,
    filter,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": width },
  };
}

function label(
  kind: LabelKind,
  options: {
    font: "Bold" | "Italic";
    size: ExpressionSpecification;
    color: string;
    spacing?: number;
    /** Water names sit on open water and need no outline. */
    halo?: boolean;
    minzoom?: number;
    maxzoom?: number;
  },
): LayerSpecification {
  return {
    id: `map-label-${kind}`,
    type: "symbol",
    source: LABELS,
    minzoom: options.minzoom ?? 0,
    maxzoom: options.maxzoom ?? 24,
    filter: ["==", ["get", "kind"], kind],
    layout: {
      "text-field": ["get", "name"],
      "text-font": [`Noto Sans ${options.font}`],
      "text-size": options.size,
      "text-letter-spacing": options.spacing ?? 0,
      "text-max-width": kind === "destination" || kind === "passing" ? 8 : 20,
      "text-anchor": ["get", "anchor"],
      "text-rotate": ["get", "rotate"],
      "text-rotation-alignment": "map",
      "symbol-sort-key": ["-", 0, ["get", "weight"]],
      // Borough names sit on open water or park: never let them push a destination off the map.
      "text-ignore-placement": kind === "borough",
      "text-allow-overlap": kind === "borough",
    },
    paint: {
      "text-color": options.color,
      "text-halo-color": MAP_COLORS.halo,
      "text-halo-width": options.halo === false ? 0 : 1.4,
    },
  };
}

const FERRY_AREA: GeoJSON.Polygon = {
  type: "Polygon",
  coordinates: [[[-74.09, 40.63], [-74, 40.63], [-74, 40.705], [-74.09, 40.705], [-74.09, 40.63]]],
};
/** From here in, the tiles' own neighborhood names replace the hand-placed ones. */
const LOCAL_NAMES_ZOOM = 12.6;
const surfaceMotorway: FilterSpecification = [
  "all", classIs("motorway"), ["!=", ["get", "brunnel"], "tunnel"],
];

export function basemapSources(
  tiles: VectorSourceSpecification,
): Record<string, SourceSpecification> {
  const geojson = (data: GeoJSON.GeoJSON): GeoJSONSourceSpecification => ({ type: "geojson", data });
  return { [TILES]: tiles, [MASK]: geojson(dimLandData), [LABELS]: geojson(labelData), [LAST_STOPS]: geojson(lastStopData) };
}

/** Bottom to top. The map's background is `MAP_COLORS.land`. */
export const BASEMAP_LAYERS: readonly LayerSpecification[] = [
  {
    id: "park",
    type: "fill",
    source: TILES,
    "source-layer": "park",
    paint: { "fill-color": MAP_COLORS.park },
  },
  {
    id: "green",
    type: "fill",
    source: TILES,
    "source-layer": "landcover",
    filter: classIs("grass", "wood"),
    paint: { "fill-color": MAP_COLORS.park },
  },
  road("street", classIs("minor", "service"), MAP_COLORS.street, roadWidth(0.3, 1, 9), 11.5),
  road(
    "street-major",
    classIs("primary", "secondary", "tertiary", "trunk"),
    MAP_COLORS.majorStreet,
    roadWidth(0.7, 2, 13),
  ),
  {
    id: "dim-land",
    type: "fill",
    source: MASK,
    // Zoomed in, streets on the way (Brooklyn, New Jersey) come back enough to read.
    paint: { "fill-color": MAP_COLORS.dimLand, "fill-opacity": byZoom(12, 0.86, 15, 0.45) },
  },
  {
    id: "water",
    type: "fill",
    source: TILES,
    "source-layer": "water",
    // Backyard pools read as blue specks all over the island.
    filter: ["all", ["!=", ["get", "brunnel"], "tunnel"], ["!", classIs("swimming_pool")]],
    paint: { "fill-color": MAP_COLORS.water },
  },
  {
    id: "shore",
    type: "line",
    source: TILES,
    "source-layer": "water",
    filter: classIs("ocean"),
    paint: { "line-color": MAP_COLORS.shore, "line-width": 0.7, "line-opacity": 0.8 },
  },
  {
    id: "staten-island-ferry",
    type: "line",
    source: TILES,
    "source-layer": "transportation",
    filter: ["all", classIs("ferry"), ["within", FERRY_AREA]],
    paint: {
      "line-color": MAP_COLORS.ferry,
      "line-width": 1.3,
      "line-opacity": 0.45,
      "line-dasharray": [2, 2.5],
    },
  },
  road("highway-edge", surfaceMotorway, MAP_COLORS.highwayEdge, roadWidth(1.8, 4, 18)),
  road("highway", surfaceMotorway, MAP_COLORS.highway, roadWidth(0.9, 2.6, 15)),
  {
    id: "street-name",
    type: "symbol",
    source: TILES,
    "source-layer": "transportation_name",
    minzoom: 13,
    filter: ["all", classIs("primary", "secondary", "tertiary", "minor", "trunk"), ["!", viaStreet]],
    layout: {
      "symbol-placement": "line",
      "text-field": tileName,
      "text-font": ["Noto Sans Regular"],
      "text-size": byZoom(13, 9.5, 17, 13),
    },
    paint: {
      "text-color": MAP_COLORS.placeLabel,
      "text-halo-color": MAP_COLORS.halo,
      "text-halo-width": 1.3,
    },
  },
  {
    id: "via-street-name",
    type: "symbol",
    source: TILES,
    "source-layer": "transportation_name",
    minzoom: 11.5,
    filter: viaStreet,
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 320,
      "text-field": viaStreetName,
      "text-font": ["Noto Sans Bold"],
      "text-size": byZoom(11.5, 9.5, 17, 14),
    },
    paint: {
      "text-color": MAP_COLORS.placeLabel,
      "text-halo-color": MAP_COLORS.halo,
      "text-halo-width": 1.6,
    },
  },
  {
    id: "place-name",
    type: "symbol",
    source: TILES,
    "source-layer": "place",
    minzoom: LOCAL_NAMES_ZOOM,
    filter: [
      "all",
      classIs("suburb", "neighbourhood", "quarter", "hamlet", "village"),
      ["!", ["in", placeName, ["literal", destinationNames]]],
    ],
    layout: {
      "text-field": placeName,
      "text-font": ["Noto Sans Bold"],
      "text-size": byZoom(12.6, 11, 15, 14),
      "text-max-width": 7,
      "text-padding": 8,
    },
    paint: {
      "text-color": MAP_COLORS.placeLabel,
      "text-halo-color": MAP_COLORS.halo,
      "text-halo-width": 1.5,
    },
  },
  label("water", {
    font: "Italic",
    size: byZoom(10, 11, 13, 17),
    color: MAP_COLORS.waterLabel,
    spacing: 0.18,
    halo: false,
  }),
  label("far", {
    font: "Bold",
    size: byZoom(9, 10, 12, 15),
    color: MAP_COLORS.farLabel,
    spacing: 0.22,
    halo: false,
    maxzoom: LOCAL_NAMES_ZOOM,
  }),
  label("crossing", {
    font: "Italic",
    size: byZoom(10.6, 10, 14, 12.5),
    color: MAP_COLORS.placeLabel,
    minzoom: 10.6,
  }),
  label("passing", {
    font: "Bold",
    size: byZoom(10.8, 9.5, 12.6, 11.5),
    color: MAP_COLORS.farLabel,
    minzoom: 10.8,
    maxzoom: LOCAL_NAMES_ZOOM,
  }),
  label("destination", {
    font: "Bold",
    size: byZoom(9.5, 10, 11, 11.5, 14, 15),
    color: MAP_COLORS.destinationLabel,
    minzoom: 9.5,
    maxzoom: 15,
  }),
  label("borough", {
    font: "Bold",
    size: byZoom(9, 11, 12, 20),
    color: MAP_COLORS.boroughLabel,
    spacing: 0.16,
    halo: false,
    maxzoom: LOCAL_NAMES_ZOOM,
  }),
];

/** Ring at the end of each line, over the lines until the stop dots take over. */
export const LAST_STOP_LAYER: LayerSpecification = {
  id: "last-stops",
  type: "circle",
  source: LAST_STOPS,
  minzoom: 9.5,
  maxzoom: 13,
  paint: {
    "circle-radius": byZoom(9.5, 2.5, 13, 5),
    "circle-color": "#ffffff",
    "circle-stroke-color": MAP_COLORS.destinationLabel,
    "circle-stroke-width": byZoom(9.5, 1.5, 13, 2.2),
  },
};
