import { arrivalsNearRadiusMeters } from "@config/arrivals";
import type { Feature, Polygon } from "geojson";
import type {
  GeoJSONSource,
  LayerSpecification,
  Map as MlMap,
  SourceSpecification,
} from "maplibre-gl";
import { accuracyCirclePolygon, shouldShowGpsAccuracyCircle, type DeviceGpsFix } from "./device-gps";

const RADIUS_SOURCE = "nearby-radius";
const ACCURACY_SOURCE = "device-gps-accuracy";

/** Same blue as --c-map-location in tokens.css, so the rings match the dot and the pin. */
const LOCATION_BLUE = "#1a73f0";
/** Enough points that the big ring reads as a curve, not a polygon, when zoomed in. */
const RING_STEPS = 256;

const EMPTY = { type: "FeatureCollection" as const, features: [] as Feature<Polygon>[] };
// tolerance 0: MapLibre's default simplification flattens the curve into visible corners.
const ringSource = (): SourceSpecification => ({ type: "geojson", data: EMPTY, tolerance: 0 });

/** In the map's first style, so a ring never has to wait for the basemap to settle. */
export const LOCATION_RING_SOURCES: Record<string, SourceSpecification> = {
  [RADIUS_SOURCE]: ringSource(),
  [ACCURACY_SOURCE]: ringSource(),
};

/** Drawn over the basemap and under the route lines, stops and labels. */
export const LOCATION_RING_LAYERS: LayerSpecification[] = [
  {
    id: "nearby-radius-fill",
    type: "fill",
    source: RADIUS_SOURCE,
    paint: { "fill-color": LOCATION_BLUE, "fill-opacity": 0.08, "fill-antialias": false },
  },
  // White edge, so the line holds up on water and parks as well as on land.
  {
    id: "nearby-radius-casing",
    type: "line",
    source: RADIUS_SOURCE,
    paint: { "line-color": "#ffffff", "line-opacity": 0.85, "line-width": 4.5 },
  },
  {
    id: "nearby-radius-line",
    type: "line",
    source: RADIUS_SOURCE,
    paint: { "line-color": LOCATION_BLUE, "line-opacity": 0.6, "line-width": 1.75 },
  },
  {
    id: "device-gps-accuracy-fill",
    type: "fill",
    source: ACCURACY_SOURCE,
    paint: { "fill-color": LOCATION_BLUE, "fill-opacity": 0.14 },
  },
];

/** The basemap goes under this layer. */
export const LOWEST_LOCATION_RING_LAYER = LOCATION_RING_LAYERS[0].id;

function setRing(map: MlMap, sourceId: string, ring: Feature<Polygon> | null) {
  map.getSource<GeoJSONSource>(sourceId)?.setData({ ...EMPTY, features: ring ? [ring] : [] });
}

/** Draw the nearby search radius, or clear it when `center` is null. */
export function setNearbyRadiusRing(
  map: MlMap,
  center: { lon: number; lat: number } | null,
  nearMiles: number | null,
) {
  setRing(
    map,
    RADIUS_SOURCE,
    center &&
      accuracyCirclePolygon(
        center.lon,
        center.lat,
        arrivalsNearRadiusMeters(nearMiles),
        RING_STEPS,
      ),
  );
}

/** Draw how far off the GPS fix could be, or clear it when `fix` is null. */
export function setGpsAccuracyRing(map: MlMap, fix: DeviceGpsFix | null) {
  setRing(
    map,
    ACCURACY_SOURCE,
    fix && shouldShowGpsAccuracyCircle(fix.accuracyMeters)
      ? accuracyCirclePolygon(fix.lon, fix.lat, fix.accuracyMeters, RING_STEPS)
      : null,
  );
}
