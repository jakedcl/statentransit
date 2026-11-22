import { useEffect, useRef } from "preact/hooks";
import type { VehiclePosition } from "../lib/types";
import type { StoredUserLocation } from "../lib/user-location";

export default function RouteMap({
  vehicles,
  userLocation,
  routeId,
}: {
  vehicles: VehiclePosition[];
  userLocation: StoredUserLocation | null;
  routeId: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const map = L.map(host, {
        zoomControl: true,
        attributionControl: true,
      });
      mapRef.current = map;

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      const bounds = L.latLngBounds([]);
      for (const v of vehicles) {
        const lat = v.lat;
        const lon = v.lon;
        if (lat == null || lon == null || !Number.isFinite(lat)) continue;
        const pos: [number, number] = [lat, lon];
        bounds.extend(pos);
        L.circleMarker(pos, {
          radius: 9,
          color: "#0039A6",
          weight: 2,
          fillColor: "#0039A6",
          fillOpacity: 0.9,
        })
          .bindPopup(v.currentStopName ?? routeId)
          .addTo(map);
      }

      if (userLocation) {
        const you: [number, number] = [userLocation.lat, userLocation.lon];
        bounds.extend(you);
        L.circleMarker(you, {
          radius: 8,
          color: "#111",
          weight: 2,
          fillColor: "#fff",
          fillOpacity: 1,
        })
          .bindPopup("You")
          .addTo(map);
      }

      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2));
      } else {
        map.setView([40.612, -74.075], 11);
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [vehicles, userLocation, routeId]);

  return (
    <div
      class="route-map-wrap"
      aria-label={`Live map for ${routeId}`}
      ref={hostRef}
    />
  );
}

let leafletCssLoaded = false;

function ensureLeafletCss() {
  if (leafletCssLoaded || typeof document === "undefined") return;
  leafletCssLoaded = true;
  const existing = document.querySelector('link[data-leaflet-css="1"]');
  if (existing) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  link.dataset.leafletCss = "1";
  document.head.appendChild(link);
}