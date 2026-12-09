import type { Feature as GeoFeature, LineString, Point } from "geojson";
import maplibregl, {
  type FilterSpecification,
  type GeoJSONSource,
  type Map as MlMap,
  type PaddingOptions,
} from "maplibre-gl";
import { routeMapColor } from "@config/route-palette";
import { fetchRouteVehicles } from "../lib/api";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import type { TripPlanOption } from "../lib/types";

const ACCENT = "#0039a6";
const ALIGHT_COLOR = "#ff6319";
const VEHICLE_POLL_MS = 30_000;
const FIT_MAX_ZOOM = 15;
const SOURCE = "trip-plan";

type Pt = [number, number];
type Feature = GeoFeature<Point | LineString>;
type TripPoint = { lat: number; lon: number; label?: string };

/** What the overlay draws. `SceneTrip` fits; endpoints may carry a label for the tap popup. */
export type OverlayTrip = { option: TripPlanOption; start: TripPoint; end: TripPoint };

export type TripOverlay = {
  /** Draw a trip (and frame it), or clear it with null. */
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

function busMarkerEl(routeShort: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "bus-marker";
  el.innerHTML = buildNetworkBusMarkerHtml({
    routeShort,
    color: routeMapColor(routeShort),
    bearing: null,
  });
  return el;
}

/**
 * Trip layers on the shared map: dashed walk-to, white-cased ride, dashed walk-from,
 * start/end/board/alight dots (tap for the name) and the live boarding bus.
 * `getPadding` returns the sheet-aware camera padding used to frame the trip.
 */
export function attachTripOverlay(map: MlMap, getPadding: () => Required<PaddingOptions>): TripOverlay {
  const host = map.getContainer();
  let destroyed = false;
  let ready = false;
  let current: OverlayTrip | null = null;
  let bus: maplibregl.Marker | undefined;
  let timer: number | undefined;
  let stopPolling: (() => void) | undefined;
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

  const stopBus = () => {
    stopPolling?.();
    stopPolling = undefined;
    bus?.remove();
    bus = undefined;
  };

  const startBus = (option: TripPlanOption) => {
    stopBus();
    let cancelled = false;
    const boarding = option.nextArrivals.find(
      (a) => a.trackingState === "live" && a.vehicleRef,
    )?.vehicleRef;
    const refresh = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const { vehicles } = await fetchRouteVehicles(option.routeShortName);
          if (cancelled) return;
          const live = vehicles.filter(
            (v) => v.trackingState === "live" && Number.isFinite(v.lat) && Number.isFinite(v.lon),
          );
          const vehicle = live.find((v) => v.vehicleRef === boarding) ?? live[0];
          if (vehicle?.lat == null || vehicle.lon == null) {
            bus?.remove();
            bus = undefined;
          } else if (bus) {
            bus.setLngLat([vehicle.lon, vehicle.lat]);
          } else {
            bus = new maplibregl.Marker({ element: busMarkerEl(option.routeShortName), anchor: "center" })
              .setLngLat([vehicle.lon, vehicle.lat])
              .setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(popupText(`${option.routeShortName} live`)))
              .addTo(map);
          }
        } catch {
          // The itinerary still shows when vehicle monitoring fails.
        }
      }
      if (!cancelled) timer = window.setTimeout(() => void refresh(), VEHICLE_POLL_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    stopPolling = () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    void refresh();
  };

  const apply = () => {
    if (destroyed || !ready) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    popup?.remove();
    const trip = current;
    if (!trip) {
      stopBus();
      source.setData({ type: "FeatureCollection", features: [] });
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
      return;
    }
    const { option, start, end } = trip;
    const from: Pt = [start.lon, start.lat];
    const to: Pt = [end.lon, end.lat];
    const board: Pt = [option.boardLon, option.boardLat];
    const alight: Pt = [option.alightLon, option.alightLat];
    const route: Pt[] = option.pathCoords.map(({ lat, lon }) => [lon, lat]);
    const bounds = new maplibregl.LngLatBounds();
    for (const c of [from, board, ...route, alight, to]) bounds.extend(c);
    source.setData({
      type: "FeatureCollection",
      features: [
        line("walkTo", [from, board]),
        line("ride", route.length > 1 ? route : [board, alight]),
        line("walkFrom", [alight, to]),
        dot("start", from, start.label ?? "Start"),
        dot("end", to, end.label ?? "Destination"),
        dot("board", board, option.boardStopName),
        dot("alight", alight, option.alightStopName),
      ],
    });
    host.dataset.tripRoute = option.routeShortName;
    startBus(option);

    // fitBounds counts the padding the camera already carries; start from none.
    map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    const base = getPadding();
    const margin = 24;
    map.fitBounds(bounds, {
      padding: {
        top: base.top + margin,
        right: base.right + margin,
        bottom: base.bottom + margin,
        left: base.left + margin,
      },
      maxZoom: FIT_MAX_ZOOM,
      duration: 0,
    });
    // Screen box (px, map-relative) of the fitted trip, for e2e.
    const sw = map.project(bounds.getSouthWest());
    const ne = map.project(bounds.getNorthEast());
    host.dataset.tripBox = [sw.x, ne.y, ne.x, sw.y].map(Math.round).join(",");
  };

  const init = () => {
    if (destroyed || ready) return;
    addTripLayers(map);
    map.on("click", "trip-points", onPointClick);
    map.on("mouseenter", "trip-points", onEnter);
    map.on("mouseleave", "trip-points", onLeave);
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
      stopBus();
      popup?.remove();
      if (ready && map.getStyle()) {
        map.off("click", "trip-points", onPointClick);
        map.off("mouseenter", "trip-points", onEnter);
        map.off("mouseleave", "trip-points", onLeave);
        for (const id of ["trip-points", "trip-ride", "trip-ride-casing", "trip-walk-from", "trip-walk-to"]) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      }
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
    },
  };
}
