import type { Feature as GeoFeature, LineString, Point } from "geojson";
import { useEffect, useRef, useState } from "preact/hooks";
import maplibregl, {
  type FilterSpecification,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type Map as MlMap,
} from "maplibre-gl";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { fetchRouteVehicles } from "../lib/api";
import { loadStandaloneBasemapStyle } from "../lib/network-map-maplibre";
import { ensureMaplibreCss } from "../lib/maplibre-css";
import type { TripPlanOption } from "../lib/types";

const ACCENT = "#0039a6";
const ALIGHT_COLOR = "#ff6319";
const FIT_PADDING = 48;
const VEHICLE_POLL_MS = 30_000;
const SOURCE = "trip-plan";
// From Tottenville through the Manhattan SIM boarding corridors.
const OVERVIEW_BOUNDS: LngLatBoundsLike = [[-74.27, 40.49], [-73.95, 40.79]];

type TripPoint = { lat: number; lon: number; label?: string };
type Pt = [number, number];
type Feature = GeoFeature<Point | LineString>;

const line = (kind: string, coords: Pt[]): Feature => ({
  type: "Feature",
  properties: { kind },
  geometry: { type: "LineString", coordinates: coords },
});
const point = (kind: string, coord: Pt, label: string): Feature => ({
  type: "Feature",
  properties: { kind, label },
  geometry: { type: "Point", coordinates: coord },
});

function addTripLayers(map: MlMap) {
  map.addSource(SOURCE, {
    type: "geojson",
    data: { type: "FeatureCollection", features: [] },
  });
  // Under the basemap's labels so street names stay readable.
  const before = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const walk = (id: string, kind: string, color: string) =>
    map.addLayer(
      {
        id,
        type: "line",
        source: SOURCE,
        filter: ["==", ["get", "kind"], kind],
        layout: { "line-cap": "round" },
        paint: { "line-color": color, "line-width": 3, "line-opacity": 0.75, "line-dasharray": [1.5, 2] },
      },
      before,
    );
  walk("trip-walk-to", "walkTo", ACCENT);
  walk("trip-walk-from", "walkFrom", ALIGHT_COLOR);
  const ride: FilterSpecification = ["==", ["get", "kind"], "ride"];
  map.addLayer(
    {
      id: "trip-ride-casing",
      type: "line",
      source: SOURCE,
      filter: ride,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": "#ffffff", "line-width": 10 },
    },
    before,
  );
  map.addLayer(
    {
      id: "trip-ride",
      type: "line",
      source: SOURCE,
      filter: ride,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": ACCENT, "line-width": 6, "line-opacity": 0.95 },
    },
    before,
  );
  map.addLayer({
    id: "trip-points",
    type: "circle",
    source: SOURCE,
    filter: ["==", ["geometry-type"], "Point"],
    paint: {
      "circle-radius": ["match", ["get", "kind"], ["board", "alight"], 10, 7],
      "circle-color": [
        "match", ["get", "kind"],
        "alight", ALIGHT_COLOR,
        "end", "#ffffff",
        ACCENT,
      ],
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

export default function TripPlanMap({
  start,
  end,
  option,
}: {
  start: TripPoint;
  end: TripPoint;
  option: TripPlanOption | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let created: MlMap | undefined;

    void loadStandaloneBasemapStyle().then((style) => {
      if (cancelled) return;
      ensureMaplibreCss();
      created = new maplibregl.Map({
        container: host,
        style,
        bounds: OVERVIEW_BOUNDS,
        minZoom: 9,
        maxZoom: 19,
        attributionControl: { compact: true },
        fadeDuration: 0,
      });
      const m = created;
      m.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        window.matchMedia("(min-width: 1024px)").matches ? "top-right" : "top-left",
      );
      m.on("click", "trip-points", (e) => {
        const label = e.features?.[0]?.properties?.label;
        if (typeof label !== "string" || !label) return;
        new maplibregl.Popup({ offset: 12 })
          .setLngLat((e.features![0].geometry as Point).coordinates as Pt)
          .setDOMContent(popupText(label))
          .addTo(m);
      });
      m.on("mouseenter", "trip-points", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "trip-points", () => (m.getCanvas().style.cursor = ""));
      m.once("load", () => {
        if (cancelled) return;
        addTripLayers(m);
        host.dataset.basemap = style.sources["esri-base"] ? "esri" : "openfreemap";
        setMap(m);
      });
    });

    return () => {
      cancelled = true;
      created?.remove();
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!map || !host) return;
    let cancelled = false;
    let vehicleTimer: number | undefined;
    let bus: maplibregl.Marker | undefined;

    const bounds = new maplibregl.LngLatBounds();
    const features: Feature[] = [];
    const extend = (c: Pt) => bounds.extend(c);

    if (option) {
      const from: Pt = [start.lon, start.lat];
      const to: Pt = [end.lon, end.lat];
      const board: Pt = [option.boardLon, option.boardLat];
      const alight: Pt = [option.alightLon, option.alightLat];
      const route: Pt[] = option.pathCoords.map(({ lat, lon }) => [lon, lat]);
      for (const c of [from, board, ...route, alight, to]) extend(c);
      features.push(
        line("walkTo", [from, board]),
        line("ride", route.length > 1 ? route : [board, alight]),
        line("walkFrom", [alight, to]),
        point("start", from, start.label ?? "Start"),
        point("end", to, end.label ?? "Destination"),
        point("board", board, option.boardStopName),
        point("alight", alight, option.alightStopName),
      );
      host.dataset.tripRoute = option.routeShortName;

      const boardingVehicle = option.nextArrivals.find(
        (arrival) => arrival.trackingState === "live" && arrival.vehicleRef,
      )?.vehicleRef;
      const refresh = async () => {
        try {
          const { vehicles } = await fetchRouteVehicles(option.routeShortName);
          if (cancelled) return;
          const live = vehicles.filter(
            (v) => v.trackingState === "live" && Number.isFinite(v.lat) && Number.isFinite(v.lon),
          );
          const vehicle = live.find((v) => v.vehicleRef === boardingVehicle) ?? live[0];
          if (vehicle?.lat == null || vehicle.lon == null) {
            bus?.remove();
            bus = undefined;
            return;
          }
          const lngLat: Pt = [vehicle.lon, vehicle.lat];
          if (bus) bus.setLngLat(lngLat);
          else {
            bus = new maplibregl.Marker({ element: busMarkerEl(option.routeShortName), anchor: "center" })
              .setLngLat(lngLat)
              .setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(popupText(`${option.routeShortName} live`)))
              .addTo(map);
          }
        } catch {
          // The itinerary can still be displayed when vehicle monitoring fails.
        } finally {
          if (!cancelled) vehicleTimer = window.setTimeout(() => void refresh(), VEHICLE_POLL_MS);
        }
      };
      void refresh();
    } else {
      delete host.dataset.tripRoute;
      delete host.dataset.tripBox;
    }

    (map.getSource(SOURCE) as GeoJSONSource).setData({ type: "FeatureCollection", features });

    const fit = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      map.resize();
      map.fitBounds(bounds.isEmpty() ? OVERVIEW_BOUNDS : bounds, {
        padding: FIT_PADDING,
        maxZoom: 15,
        duration: 0,
      });
      // Screen box (px, map-relative) of the fitted trip, for e2e.
      if (!bounds.isEmpty()) {
        const sw = map.project(bounds.getSouthWest());
        const ne = map.project(bounds.getNorthEast());
        host.dataset.tripBox = [sw.x, ne.y, ne.x, sw.y].map(Math.round).join(",");
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    return () => {
      cancelled = true;
      if (vehicleTimer !== undefined) window.clearTimeout(vehicleTimer);
      observer.disconnect();
      bus?.remove();
    };
  }, [map, start, end, option]);

  return <div class="plan-map-host" ref={hostRef} role="region" aria-label="Trip map" />;
}
