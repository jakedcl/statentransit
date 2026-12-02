import { useEffect, useRef } from "preact/hooks";
import { fetchRouteVehicles } from "../lib/api";
import { ensureLeafletCss } from "../lib/leaflet-css";
import type { TripPlanOption } from "../lib/types";

const ROUTE_WEIGHT = 6;
const ACCENT = "#0039a6";
const BOARD_COLOR = "#0039a6";
const ALIGHT_COLOR = "#ff6319";

export default function TripPlanMap({
  start,
  end,
  option,
}: {
  start: { lat: number; lon: number; label?: string };
  end: { lat: number; lon: number; label?: string };
  option: TripPlanOption;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let pollTimer: number | undefined;

    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      const map = L.map(host, { zoomControl: true, attributionControl: true });
      L.tileLayer(
        "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
        {
          maxZoom: 20,
          subdomains: "abcd",
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        },
      ).addTo(map);

      const bounds = L.latLngBounds([]);
      const startLatLng: [number, number] = [start.lat, start.lon];
      const endLatLng: [number, number] = [end.lat, end.lon];
      const boardLatLng: [number, number] = [option.boardLat, option.boardLon];
      const alightLatLng: [number, number] = [option.alightLat, option.alightLon];
      bounds.extend(startLatLng);
      bounds.extend(endLatLng);
      bounds.extend(boardLatLng);
      bounds.extend(alightLatLng);

      L.circleMarker(startLatLng, {
        radius: 7,
        color: BOARD_COLOR,
        weight: 2,
        fillColor: "#fff",
        fillOpacity: 1,
      })
        .bindPopup(start.label ?? "Start")
        .addTo(map);

      L.circleMarker(endLatLng, {
        radius: 7,
        color: ALIGHT_COLOR,
        weight: 2,
        fillColor: "#fff",
        fillOpacity: 1,
      })
        .bindPopup(end.label ?? "Destination")
        .addTo(map);

      L.circleMarker(boardLatLng, {
        radius: 10,
        color: BOARD_COLOR,
        weight: 3,
        fillColor: BOARD_COLOR,
        fillOpacity: 1,
      })
        .bindPopup(option.boardStopName)
        .addTo(map);

      L.circleMarker(alightLatLng, {
        radius: 10,
        color: ALIGHT_COLOR,
        weight: 3,
        fillColor: ALIGHT_COLOR,
        fillOpacity: 0.95,
      })
        .bindPopup(option.alightStopName)
        .addTo(map);

      L.polyline([startLatLng, boardLatLng], {
        color: ACCENT,
        weight: 3,
        dashArray: "6 8",
        opacity: 0.75,
      }).addTo(map);

      const path: [number, number][] = option.pathCoords.map((c) => [c.lat, c.lon]);
      if (path.length) {
        L.polyline(path, {
          color: ACCENT,
          weight: ROUTE_WEIGHT,
          opacity: 0.95,
        }).addTo(map);
        for (const pt of path) bounds.extend(pt);
      } else {
        L.polyline([boardLatLng, alightLatLng], {
          color: ACCENT,
          weight: ROUTE_WEIGHT,
          opacity: 0.85,
        }).addTo(map);
      }

      L.polyline([alightLatLng, endLatLng], {
        color: ALIGHT_COLOR,
        weight: 3,
        dashArray: "6 8",
        opacity: 0.75,
      }).addTo(map);

      const busLayer = L.layerGroup().addTo(map);
      let vehicleMarker: L.CircleMarker | null = null;

      const refreshVehicles = async () => {
        if (cancelled) return;
        try {
          const payload = await fetchRouteVehicles(option.routeShortName);
          const v = payload.vehicles[0];
          busLayer.clearLayers();
          vehicleMarker = null;
          if (!v || v.lat == null || v.lon == null) return;
          vehicleMarker = L.circleMarker([v.lat, v.lon], {
            radius: 9,
            color: "#fff",
            weight: 3,
            fillColor: ACCENT,
            fillOpacity: 1,
          }).bindPopup(`${option.routeShortName} live`);
          vehicleMarker.addTo(busLayer);
          bounds.extend([v.lat, v.lon]);
        } catch {
          /* ignore live bus errors on map */
        }
      };

      await refreshVehicles();
      pollTimer = window.setInterval(() => void refreshVehicles(), 30_000);

      map.fitBounds(bounds.pad(0.12));

      return () => {
        if (pollTimer) window.clearInterval(pollTimer);
        map.remove();
      };
    })();

    return () => {
      cancelled = true;
    };
  }, [start, end, option]);

  return (
    <div class="trip-plan-map" ref={hostRef} aria-label="Trip map" />
  );
}