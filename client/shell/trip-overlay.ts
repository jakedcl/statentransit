import type { Feature as GeoFeature, LineString, Point } from "geojson";
import maplibregl, {
  type FilterSpecification,
  type GeoJSONSource,
  type Map as MlMap,
} from "maplibre-gl";
import { FERRY_LINE_DASH } from "../lib/ferry-layers";
import { maxSegmentMeters } from "../lib/trip-ride-geometry";

const ACCENT = "#1f5fbf";
const ALIGHT_COLOR = "#ff6319";
const SOURCE = "trip-plan";

type Pt = [number, number];
type Feature = GeoFeature<Point | LineString>;
type TripPoint = { lat: number; lon: number; label?: string };

export type OverlayRide = {
  routeShortName: string;
  mode: "bus" | "ferry" | "shuttle";
  color: string;
  dashed: boolean;
  boardLat: number;
  boardLon: number;
  alightLat: number;
  alightLon: number;
  boardStopName: string;
  alightStopName: string;
  /** Ride shape in MapLibre order ([lon, lat]). */
  rideLine?: Pt[];
};

/** What the overlay draws. Endpoints may carry a label for the tap popup. */
export type OverlayTrip = {
  id: string;
  start: TripPoint;
  end: TripPoint;
  rides: OverlayRide[];
};

export type TripOverlay = {
  /** Draw a trip, or clear it with null. The camera frames separately. */
  setTrip: (trip: OverlayTrip | null) => void;
  destroy: () => void;
};

const line = (
  kind: string,
  coords: Pt[],
  extra: Record<string, string | number> = {},
): Feature => ({
  type: "Feature",
  properties: { kind, ...extra },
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
  walk("trip-walk-transfer", "walkTransfer", ACCENT);
  walk("trip-walk-from", "walkFrom", ALIGHT_COLOR);
  const ride: FilterSpecification = ["==", ["get", "kind"], "ride"];
  const busRide: FilterSpecification = [
    "all",
    ride,
    ["!=", ["get", "dashed"], 1],
  ];
  const ferryRide: FilterSpecification = [
    "all",
    ride,
    ["==", ["get", "dashed"], 1],
  ];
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
    filter: busRide,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ["get", "color"], "line-width": 6, "line-opacity": 0.95 },
  });
  map.addLayer({
    id: "trip-ride-ferry",
    type: "line",
    source: SOURCE,
    filter: ferryRide,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 6,
      "line-opacity": 0.95,
      "line-dasharray": FERRY_LINE_DASH,
    },
  });
  map.addLayer({
    id: "trip-points",
    type: "circle",
    source: SOURCE,
    filter: ["==", ["geometry-type"], "Point"],
    paint: {
      "circle-radius": ["match", ["get", "kind"], ["board", "alight", "change"], 10, 7],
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

function rideCoords(ride: OverlayRide): Pt[] {
  return ride.rideLine && ride.rideLine.length >= 2 ? ride.rideLine : [];
}

function samePoint(a: Pt, b: Pt): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

/** Coordinates the overlay draws, in walk and ride order. */
export function tripOverlayCoords(trip: OverlayTrip): Pt[] {
  const coords: Pt[] = [pointCoord(trip.start)];
  for (const ride of trip.rides) {
    coords.push([ride.boardLon, ride.boardLat], ...rideCoords(ride), [
      ride.alightLon,
      ride.alightLat,
    ]);
  }
  coords.push(pointCoord(trip.end));
  return coords;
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
  id: string;
}): string {
  return [
    trip.start.lat,
    trip.start.lon,
    trip.end.lat,
    trip.end.lon,
    trip.id,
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

function tripFeatures(trip: OverlayTrip): Feature[] {
  const from = pointCoord(trip.start);
  const to = pointCoord(trip.end);
  const features: Feature[] = [];
  const first = trip.rides[0];
  const last = trip.rides[trip.rides.length - 1];
  if (first) {
    features.push(line("walkTo", [from, [first.boardLon, first.boardLat]]));
  }
  for (let i = 0; i < trip.rides.length; i++) {
    const ride = trip.rides[i];
    const route = rideCoords(ride);
    if (route.length >= 2) {
      features.push(
        line("ride", route, {
          color: ride.color,
          dashed: ride.dashed ? 1 : 0,
          route: ride.routeShortName,
        }),
      );
    }
    const next = trip.rides[i + 1];
    if (next) {
      const alight: Pt = [ride.alightLon, ride.alightLat];
      const board: Pt = [next.boardLon, next.boardLat];
      if (!samePoint(alight, board)) {
        features.push(line("walkTransfer", [alight, board]));
      }
    }
  }
  if (last) {
    features.push(line("walkFrom", [[last.alightLon, last.alightLat], to]));
  }
  features.push(dot("start", from, trip.start.label ?? "Start"));
  features.push(dot("end", to, trip.end.label ?? "Destination"));
  for (let i = 0; i < trip.rides.length; i++) {
    const ride = trip.rides[i];
    const board: Pt = [ride.boardLon, ride.boardLat];
    const alight: Pt = [ride.alightLon, ride.alightLat];
    const prev = trip.rides[i - 1];
    if (i === 0) {
      features.push(dot("board", board, ride.boardStopName));
    } else if (prev && samePoint([prev.alightLon, prev.alightLat], board)) {
      features.push(dot("change", board, ride.boardStopName));
    } else {
      features.push(dot("board", board, ride.boardStopName));
    }
    if (i === trip.rides.length - 1) {
      features.push(dot("alight", alight, ride.alightStopName));
    } else {
      const next = trip.rides[i + 1];
      if (!next || !samePoint(alight, [next.boardLon, next.boardLat])) {
        features.push(dot("alight", alight, ride.alightStopName));
      }
    }
  }
  return features;
}

/**
 * Trip layers on the shared map: dashed walks, white-cased rides, ferry rides
 * dashed like the boat-route lines, and start/end/board/change/alight dots.
 * Drawing only; `createMapCamera.fitTrip` owns framing.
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
      delete host.dataset.tripFerryLine;
      return;
    }
    source.setData({
      type: "FeatureCollection",
      features: tripFeatures(trip),
    });
    host.dataset.tripRoute = tripRouteLabel(trip.rides.map((ride) => ride.routeShortName));
    const busLines = trip.rides
      .filter((ride) => ride.mode === "bus")
      .map((ride) => rideCoords(ride))
      .filter((route) => route.length >= 2);
    if (busLines.length) {
      const maxSeg = Math.max(
        ...busLines.map((route) =>
          maxSegmentMeters(route.map(([lon, lat]) => [lat, lon] as [number, number])),
        ),
      );
      host.dataset.tripRideMaxSegM = String(Math.round(maxSeg));
    } else {
      delete host.dataset.tripRideMaxSegM;
    }
    const ferryDrawn = trip.rides.some(
      (ride) => ride.mode === "ferry" && rideCoords(ride).length >= 2,
    );
    if (ferryDrawn) host.dataset.tripFerryLine = "on";
    else delete host.dataset.tripFerryLine;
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
        for (const id of [
          "trip-points",
          "trip-ride-ferry",
          "trip-ride",
          "trip-ride-casing",
          "trip-walk-from",
          "trip-walk-transfer",
          "trip-walk-to",
        ]) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      }
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
      delete host.dataset.tripRideMaxSegM;
      delete host.dataset.tripFerryLine;
    },
  };
}
