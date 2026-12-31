import type { Feature as GeoFeature, LineString, Point } from "geojson";
import maplibregl, {
  type FilterSpecification,
  type GeoJSONSource,
  type Map as MlMap,
} from "maplibre-gl";
import { maxSegmentMeters } from "../lib/trip-ride-geometry";
import type { TripPlanOption } from "../lib/types";

const ACCENT = "#1f5fbf";
const ALIGHT_COLOR = "#ff6319";
const SOURCE = "trip-plan";

type Pt = [number, number];
type Feature = GeoFeature<Point | LineString>;
type TripPoint = { lat: number; lon: number; label?: string };

/** What the overlay draws. `SceneTrip` fits; endpoints may carry a label for the tap popup. */
export type OverlayTrip = {
  option: TripPlanOption;
  start: TripPoint;
  end: TripPoint;
  /** When set, follows the route shape between board and alight ([lon, lat]). */
  rideLine?: Pt[];
};

export type TripOverlay = {
  /** Draw a trip, or clear it with null. The camera frames separately. */
  setTrip: (trip: OverlayTrip | null) => void;
  destroy: () => void;
};

const line = (kind: string, coords: Pt[]): Feature => ({
  type: "Feature",
  properties: { kind },
  geometry: { type: "LineString", coordinates: coords },
});
const dot = (kind: string, coord: Pt, label: string): Feature => ({
  type: "Feature",
  properties: { kind, label },
  geometry: { type: "Point", coordinates: coord },
});

function addTripLayers(map: MlMap) {
  if (map.getSource(SOURCE)) return;
  map.addSource(SOURCE, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // On top of the muted network lines so the chosen trip reads clearly.
  const walk = (id: string, kind: string, color: string) =>
    map.addLayer({
      id,
      type: "line",
      source: SOURCE,
      filter: ["==", ["get", "kind"], kind],
      layout: { "line-cap": "round" },
      paint: { "line-color": color, "line-width": 3, "line-opacity": 0.75, "line-dasharray": [1.5, 2] },
    });
  walk("trip-walk-to", "walkTo", ACCENT);
  walk("trip-walk-from", "walkFrom", ALIGHT_COLOR);
  const ride: FilterSpecification = ["==", ["get", "kind"], "ride"];
  map.addLayer({
    id: "trip-ride-casing",
    type: "line",
    source: SOURCE,
    filter: ride,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#ffffff", "line-width": 10 },
  });
  map.addLayer({
    id: "trip-ride",
    type: "line",
    source: SOURCE,
    filter: ride,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ACCENT, "line-width": 6, "line-opacity": 0.95 },
  });
  map.addLayer({
    id: "trip-points",
    type: "circle",
    source: SOURCE,
    filter: ["==", ["geometry-type"], "Point"],
    paint: {
      "circle-radius": ["match", ["get", "kind"], ["board", "alight"], 10, 7],
      "circle-color": ["match", ["get", "kind"], "alight", ALIGHT_COLOR, "end", "#ffffff", ACCENT],
      "circle-stroke-width": 2,
      "circle-stroke-color": ["match", ["get", "kind"], "end", ALIGHT_COLOR, "#ffffff"],
    },
  });
}

function popupText(label: string): HTMLElement {
  const text = document.createElement("span");
  text.textContent = label;
  return text;
}

function pointCoord(point: TripPoint): Pt {
  return [point.lon, point.lat];
}

/** Coordinates the overlay draws, in walk-to / ride / walk-from order. */
export function tripOverlayCoords(trip: OverlayTrip): Pt[] {
  const from = pointCoord(trip.start);
  const to = pointCoord(trip.end);
  const board: Pt = [trip.option.boardLon, trip.option.boardLat];
  const alight: Pt = [trip.option.alightLon, trip.option.alightLat];
  const route: Pt[] = trip.rideLine && trip.rideLine.length >= 2 ? trip.rideLine : [];
  return [from, board, ...route, alight, to];
}

/** Southwest / northeast corners for `fitTrip`. */
export function tripOverlayBounds(
  trip: OverlayTrip,
): [[number, number], [number, number]] | null {
  const coords = tripOverlayCoords(trip);
  if (!coords.length) return null;
  let west = coords[0][0];
  let south = coords[0][1];
  let east = coords[0][0];
  let north = coords[0][1];
  for (const [lon, lat] of coords) {
    west = Math.min(west, lon);
    south = Math.min(south, lat);
    east = Math.max(east, lon);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}

/**
 * Framing identity: start, end and trip. A refresh that only changes a stop
 * keeps this key, so the camera stays put.
 */
export function tripFrameKey(trip: {
  start: { lat: number; lon: number };
  end: { lat: number; lon: number };
  option: { routeShortName: string };
}): string {
  return [
    trip.start.lat,
    trip.start.lon,
    trip.end.lat,
    trip.end.lon,
    trip.option.routeShortName,
  ].join("|");
}

/** Route labels for `data-trip-route`. One ride stays a bare short name. */
export function tripRouteLabel(routes: readonly string[]): string {
  return routes.filter(Boolean).join("+");
}

function writeTripBox(map: MlMap, host: HTMLElement, trip: OverlayTrip | null) {
  if (!trip) {
    delete host.dataset.tripBox;
    return;
  }
  if (map.isMoving()) return;
  const bounds = tripOverlayBounds(trip);
  if (!bounds) {
    delete host.dataset.tripBox;
    return;
  }
  const sw = map.project(bounds[0]);
  const ne = map.project(bounds[1]);
  host.dataset.tripBox = [sw.x, ne.y, ne.x, sw.y].map(Math.round).join(",");
}

/**
 * Trip layers on the shared map: dashed walk-to, white-cased ride, dashed walk-from,
 * start/end/board/alight dots (tap for the name). Drawing only; `createMapCamera.fitTrip`
 * owns framing.
 */
export function attachTripOverlay(map: MlMap): TripOverlay {
  const host = map.getContainer();
  let destroyed = false;
  let ready = false;
  let current: OverlayTrip | null = null;
  let popup: maplibregl.Popup | undefined;

  const onPointClick = (e: maplibregl.MapLayerMouseEvent) => {
    const feature = e.features?.[0];
    const label = feature?.properties?.label;
    if (!feature || typeof label !== "string" || !label) return;
    popup?.remove();
    popup = new maplibregl.Popup({ offset: 12 })
      .setLngLat((feature.geometry as Point).coordinates as Pt)
      .setDOMContent(popupText(label))
      .addTo(map);
  };
  const onEnter = () => (map.getCanvas().style.cursor = "pointer");
  const onLeave = () => (map.getCanvas().style.cursor = "");
  const onMoveEnd = () => writeTripBox(map, host, current);

  const apply = () => {
    if (destroyed || !ready) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    popup?.remove();
    const trip = current;
    if (!trip) {
      source.setData({ type: "FeatureCollection", features: [] });
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
      delete host.dataset.tripRideMaxSegM;
      return;
    }
    const { option, start, end } = trip;
    const from = pointCoord(start);
    const to = pointCoord(end);
    const board: Pt = [option.boardLon, option.boardLat];
    const alight: Pt = [option.alightLon, option.alightLat];
    const route: Pt[] =
      trip.rideLine && trip.rideLine.length >= 2 ? trip.rideLine : [];
    const features: Feature[] = [
        line("walkTo", [from, board]),
        ...(route.length >= 2 ? [line("ride", route)] : []),
        line("walkFrom", [alight, to]),
        dot("start", from, start.label ?? "Start"),
        dot("end", to, end.label ?? "Destination"),
        dot("board", board, option.boardStopName),
        dot("alight", alight, option.alightStopName),
    ];
    source.setData({
      type: "FeatureCollection",
      features,
    });
    host.dataset.tripRoute = tripRouteLabel([option.routeShortName]);
    if (route.length >= 2) {
      const latLon = route.map(([lon, lat]) => [lat, lon] as [number, number]);
      host.dataset.tripRideMaxSegM = String(Math.round(maxSegmentMeters(latLon)));
    } else {
      delete host.dataset.tripRideMaxSegM;
    }
    writeTripBox(map, host, trip);
  };

  const init = () => {
    if (destroyed || ready) return;
    addTripLayers(map);
    map.on("click", "trip-points", onPointClick);
    map.on("mouseenter", "trip-points", onEnter);
    map.on("mouseleave", "trip-points", onLeave);
    map.on("moveend", onMoveEnd);
    ready = true;
    apply();
  };

  // Layers need a loaded style; the basemap install can briefly unload it again,
  // so retry on style/source/idle events until it settles.
  const onStyleData = () => {
    if (!map.isStyleLoaded()) return;
    map.off("styledata", onStyleData);
    map.off("sourcedata", onStyleData);
    map.off("idle", onStyleData);
    init();
  };
  if (map.isStyleLoaded()) init();
  else {
    map.on("styledata", onStyleData);
    map.on("sourcedata", onStyleData);
    map.on("idle", onStyleData);
  }

  return {
    setTrip(trip) {
      current = trip;
      apply();
    },
    destroy() {
      destroyed = true;
      map.off("styledata", onStyleData);
      map.off("sourcedata", onStyleData);
      map.off("idle", onStyleData);
      popup?.remove();
      if (ready && map.getStyle()) {
        map.off("click", "trip-points", onPointClick);
        map.off("mouseenter", "trip-points", onEnter);
        map.off("mouseleave", "trip-points", onLeave);
        map.off("moveend", onMoveEnd);
        for (const id of ["trip-points", "trip-ride", "trip-ride-casing", "trip-walk-from", "trip-walk-to"]) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      }
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
      delete host.dataset.tripRideMaxSegM;
    },
  };
}
