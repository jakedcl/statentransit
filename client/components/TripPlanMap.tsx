import { useEffect, useRef, useState } from "preact/hooks";
import type { LatLngTuple, Map as LeafletMap } from "leaflet";
import { fetchRouteVehicles } from "../lib/api";
import { leafletBusDivIcon } from "../lib/leaflet-bus-marker";
import { addLightBasemapTiles } from "../lib/leaflet-basemap";
import { ensureLeafletCss } from "../lib/leaflet-css";
import type { TripPlanOption } from "../lib/types";

const ACCENT = "#0039a6";
const ALIGHT_COLOR = "#ff6319";
const FIT_PADDING: [number, number] = [48, 48];
const VEHICLE_POLL_MS = 30_000;
// From Tottenville through the Manhattan SIM boarding corridors.
const OVERVIEW_BOUNDS: [LatLngTuple, LatLngTuple] = [[40.49, -74.27], [40.79, -73.95]];

type MapSurface = { L: typeof import("leaflet"); map: LeafletMap };
type TripPoint = { lat: number; lon: number; label?: string };

function popupText(label: string): HTMLElement {
  const text = document.createElement("span");
  text.textContent = label;
  return text;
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
  const [surface, setSurface] = useState<MapSurface | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let mounted = true;
    let map: LeafletMap | undefined;

    void import("leaflet").then((L) => {
      if (!mounted) return;
      ensureLeafletCss();
      map = L.map(host, { trackResize: false });
      addLightBasemapTiles(L, map);
      setSurface({ L, map });
    });

    return () => {
      mounted = false;
      map?.remove();
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!surface || !host) return;
    const { L, map } = surface;
    const bounds = L.latLngBounds(option ? [] : OVERVIEW_BOUNDS);
    const routeLayer = L.layerGroup().addTo(map);
    let cancelled = false;
    let vehicleTimer: number | undefined;

    const fit = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      map.invalidateSize({ pan: false });
      map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: 15, animate: false });
    };

    if (option) {
      const from: LatLngTuple = [start.lat, start.lon];
      const to: LatLngTuple = [end.lat, end.lon];
      const board: LatLngTuple = [option.boardLat, option.boardLon];
      const alight: LatLngTuple = [option.alightLat, option.alightLon];
      const route: LatLngTuple[] = option.pathCoords.map(({ lat, lon }) => [lat, lon]);
      for (const point of [from, board, ...route, alight, to]) bounds.extend(point);

      L.polyline([from, board], {
        color: ACCENT, weight: 3, dashArray: "6 8", opacity: 0.75,
      }).addTo(routeLayer);
      L.polyline(route.length > 1 ? route : [board, alight], {
        color: ACCENT, weight: 6, opacity: 0.95, className: "plan-route-line",
      }).addTo(routeLayer);
      L.polyline([alight, to], {
        color: ALIGHT_COLOR, weight: 3, dashArray: "6 8", opacity: 0.75,
      }).addTo(routeLayer);

      L.circleMarker(from, {
        radius: 7, color: "#fff", weight: 2, fillColor: ACCENT,
        fillOpacity: 1, className: "plan-start-dot",
      }).bindPopup(popupText(start.label ?? "Start")).addTo(routeLayer);
      L.circleMarker(to, {
        radius: 7, color: ALIGHT_COLOR, weight: 2, fillColor: "#fff", fillOpacity: 1,
      }).bindPopup(popupText(end.label ?? "Destination")).addTo(routeLayer);
      L.circleMarker(board, {
        radius: 10, color: "#fff", weight: 2, fillColor: ACCENT,
        fillOpacity: 1, className: "plan-board-dot",
      }).bindPopup(popupText(option.boardStopName)).addTo(routeLayer);
      L.circleMarker(alight, {
        radius: 10, color: "#fff", weight: 2, fillColor: ALIGHT_COLOR,
        fillOpacity: 1, className: "plan-alight-dot",
      }).bindPopup(popupText(option.alightStopName)).addTo(routeLayer);

      const busLayer = L.layerGroup().addTo(routeLayer);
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
          busLayer.clearLayers();
          if (vehicle?.lat == null || vehicle.lon == null) return;
          L.marker([vehicle.lat, vehicle.lon], {
            icon: leafletBusDivIcon(L, {
              routeShort: option.routeShortName,
            }),
            zIndexOffset: 900,
          })
            .bindPopup(popupText(`${option.routeShortName} live`))
            .addTo(busLayer);
        } catch {
          // The itinerary can still be displayed when vehicle monitoring fails.
        } finally {
          if (!cancelled) vehicleTimer = window.setTimeout(() => void refresh(), VEHICLE_POLL_MS);
        }
      };
      void refresh();
    }

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(host);
    return () => {
      cancelled = true;
      if (vehicleTimer !== undefined) window.clearTimeout(vehicleTimer);
      observer.disconnect();
      routeLayer.remove();
    };
  }, [surface, start, end, option]);

  return (
    <div class="plan-map-host" ref={hostRef} role="region" aria-label="Trip map" />
  );
}
