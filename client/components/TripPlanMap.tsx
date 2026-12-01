import { useEffect, useRef } from "preact/hooks";
import type { TripPlanOption } from "../lib/types";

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

    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      const map = L.map(host, { zoomControl: true, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      const bounds = L.latLngBounds([]);
      const startLatLng: [number, number] = [start.lat, start.lon];
      const endLatLng: [number, number] = [end.lat, end.lon];
      bounds.extend(startLatLng);
      bounds.extend(endLatLng);

      L.circleMarker(startLatLng, {
        radius: 9,
        color: "#0039A6",
        weight: 3,
        fillColor: "#fff",
        fillOpacity: 1,
      })
        .bindPopup(start.label ?? "Start")
        .addTo(map);

      L.circleMarker(endLatLng, {
        radius: 9,
        color: "#111",
        weight: 3,
        fillColor: "#FF6319",
        fillOpacity: 0.95,
      })
        .bindPopup(end.label ?? "Destination")
        .addTo(map);

      L.polyline([startLatLng, [option.boardLat, option.boardLon]], {
        color: "#0039A6",
        weight: 3,
        dashArray: "6 8",
        opacity: 0.75,
      }).addTo(map);

      const path: [number, number][] = option.pathCoords.map((c) => [c.lat, c.lon]);
      if (path.length) {
        L.polyline(path, { color: "#0039A6", weight: 5, opacity: 0.9 }).addTo(map);
        for (const pt of path) {
          bounds.extend(pt);
          L.circleMarker(pt, {
            radius: 4,
            color: "#0039A6",
            weight: 1,
            fillColor: "#fff",
            fillOpacity: 1,
          }).addTo(map);
        }
      }

      L.polyline([[option.alightLat, option.alightLon], endLatLng], {
        color: "#FF6319",
        weight: 3,
        dashArray: "6 8",
        opacity: 0.75,
      }).addTo(map);

      map.fitBounds(bounds.pad(0.15));

      return () => {
        map.remove();
      };
    })();

    return () => {
      cancelled = true;
    };
  }, [start, end, option]);

  return <div class="trip-plan-map" ref={hostRef} aria-label="Trip map" />;
}

function ensureLeafletCss() {
  const id = "leaflet-css";
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(link);
}