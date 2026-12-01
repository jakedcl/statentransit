import { useEffect, useRef, useState } from "preact/hooks";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { ensureLeafletCss } from "../lib/leaflet-css";
import { fetchNetworkVehicles } from "../lib/api";
import type { CompactNetworkVehicle } from "../lib/types";
import { useVisiblePolling } from "../hooks/useVisiblePolling";

const POLL_MS = 30_000;
const SI_BOUNDS: [[number, number], [number, number]] = [
  [40.49, -74.26],
  [40.79, -73.93],
];

const BUS_MARKER_SIZE = 22;
const BUS_MARKER_ANCHOR = BUS_MARKER_SIZE / 2;

function busDivIcon(L: typeof import("leaflet"), v: CompactNetworkVehicle) {
  const color = routeMapColor(v.route);
  return L.divIcon({
    className: "network-bus-marker",
    html: buildNetworkBusMarkerHtml({
      routeShort: v.route,
      color,
      bearing: v.bearing,
    }),
    iconSize: [BUS_MARKER_SIZE, BUS_MARKER_SIZE],
    iconAnchor: [BUS_MARKER_ANCHOR, BUS_MARKER_ANCHOR],
  });
}

export function ArrivalsMapStrip() {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markersRef = useRef<Map<string, import("leaflet").Marker>>(new Map());
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);

  useVisiblePolling(async () => {
    const payload = await fetchNetworkVehicles();
    setVehicles(payload.vehicles);
  }, POLL_MS);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;

    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      if (!mapRef.current) {
        const map = L.map(host, {
          zoomControl: false,
          attributionControl: false,
          dragging: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          keyboard: false,
        });
        mapRef.current = map;
        L.rectangle(SI_BOUNDS, {
          color: "transparent",
          fillColor: "#f4f6fa",
          fillOpacity: 1,
          weight: 0,
        }).addTo(map);
        map.fitBounds(SI_BOUNDS, { padding: [8, 8] });
        map.setMaxBounds(L.latLngBounds(SI_BOUNDS).pad(0.1));
      }

      const map = mapRef.current;
      const live = new Map<string, CompactNetworkVehicle>();
      for (const v of vehicles) {
        const key = v.id ?? `${v.route}-${v.lat}-${v.lon}`;
        live.set(key, v);
      }

      for (const [key, marker] of markersRef.current) {
        if (!live.has(key)) {
          marker.remove();
          markersRef.current.delete(key);
        }
      }

      for (const [key, v] of live) {
        let marker = markersRef.current.get(key);
        if (!marker) {
          marker = L.marker([v.lat, v.lon], {
            icon: busDivIcon(L, v),
            interactive: false,
          }).addTo(map);
          markersRef.current.set(key, marker);
        } else {
          marker.setLatLng([v.lat, v.lon]);
          marker.setIcon(busDivIcon(L, v));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [vehicles]);

  return (
    <a href="/map" class="arrivals-map-strip" aria-label="Open full network map">
      <div ref={hostRef} class="arrivals-map-strip__map" />
      <span class="arrivals-map-strip__hint">Expand map</span>
    </a>
  );
}