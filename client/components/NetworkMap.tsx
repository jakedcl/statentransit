import { useEffect, useRef } from "preact/hooks";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { ensureLeafletCss } from "../lib/leaflet-css";
import type { CompactNetworkVehicle, NetworkMapData } from "../lib/types";

const BUS_MARKER_SIZE = 28;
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

type RouteLayers = {
  group: import("leaflet").LayerGroup;
  lineLayers: import("leaflet").Polyline[];
  stopLayers: import("leaflet").CircleMarker[];
};

const ANIM_MS = 900;
const SI_BOUNDS: [[number, number], [number, number]] = [
  [40.49, -74.26],
  [40.79, -73.93],
];

export default function NetworkMap({
  data,
  vehicles,
  hidden,
  soloRoute,
  onStopPick,
}: {
  data: NetworkMapData;
  vehicles: CompactNetworkVehicle[];
  hidden: Set<string>;
  soloRoute: string | null;
  onStopPick: (stop: { id: string; name: string }) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const routeLayersRef = useRef<Map<string, RouteLayers>>(new Map());
  const busMarkersRef = useRef<
    Map<
      string,
      {
        marker: import("leaflet").Marker;
        lat: number;
        lon: number;
        route: string;
        bearing: number | null;
      }
    >
  >(new Map());
  const animRef = useRef<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !data) return;
    let cancelled = false;

    void (async () => {
      const L = await import("leaflet");
      ensureLeafletCss();
      if (cancelled || !hostRef.current) return;

      if (!mapRef.current) {
        const map = L.map(host, {
          zoomControl: false,
          attributionControl: true,
        });
        mapRef.current = map;
        L.control.zoom({ position: "bottomright" }).addTo(map);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map);
        map.fitBounds(SI_BOUNDS, { padding: [12, 12] });
        map.setMaxBounds(L.latLngBounds(SI_BOUNDS).pad(0.15));
      }

      const map = mapRef.current;
      const routeLayers = routeLayersRef.current;

      for (const [shortName, route] of Object.entries(data.routes)) {
        let entry = routeLayers.get(shortName);
        if (!entry) {
          const group = L.layerGroup().addTo(map);
          entry = { group, lineLayers: [], stopLayers: [] };
          routeLayers.set(shortName, entry);
        } else {
          entry.group.clearLayers();
          entry.lineLayers = [];
          entry.stopLayers = [];
        }

        const color = routeMapColor(shortName);
        const seenStops = new Set<string>();
        for (const dir of route.directions) {
          const shape =
            dir.shapeRef && data.shapes[dir.shapeRef]
              ? data.shapes[dir.shapeRef]
              : null;
          if (shape && shape.length >= 2) {
            const line = L.polyline(
              shape.map(([lat, lon]) => [lat, lon] as [number, number]),
              { color, weight: 4, opacity: 0.88, lineCap: "round", lineJoin: "round" },
            );
            line.addTo(entry.group);
            entry.lineLayers.push(line);
          }
          for (const stopId of dir.stopIds) {
            if (seenStops.has(stopId)) continue;
            seenStops.add(stopId);
            const row = data.stops[stopId];
            if (!row) continue;
            const [name, lat, lon] = row;
            const dot = L.circleMarker([lat, lon], {
              radius: 4,
              color,
              weight: 1,
              fillColor: color,
              fillOpacity: 0.95,
            });
            dot.on("click", () => onStopPick({ id: stopId, name }));
            dot.bindTooltip(name, { direction: "top", opacity: 0.95 });
            dot.addTo(entry.group);
            entry.stopLayers.push(dot);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [data, onStopPick]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const routeLayers = routeLayersRef.current;

    for (const [shortName, entry] of routeLayers) {
      const off = hidden.has(shortName);
      const solo = soloRoute != null && soloRoute !== shortName;
      const hiddenVisually = off || solo;
      const lineOpacity = hiddenVisually ? 0.12 : soloRoute === shortName ? 1 : 0.9;
      const stopOpacity = hiddenVisually ? 0.2 : soloRoute === shortName ? 1 : 0.92;
      if (off) {
        map.removeLayer(entry.group);
        continue;
      }
      if (!map.hasLayer(entry.group)) entry.group.addTo(map);
      for (const line of entry.lineLayers) line.setStyle({ opacity: lineOpacity });
      for (const stop of entry.stopLayers) stop.setStyle({ fillOpacity: stopOpacity, opacity: stopOpacity });
    }
  }, [hidden, soloRoute]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    void (async () => {
      const L = await import("leaflet");
      const markers = busMarkersRef.current;
      const activeIds = new Set<string>();

      for (const v of vehicles) {
        if (hidden.has(v.route)) continue;
        if (soloRoute && soloRoute !== v.route) continue;
        const id = v.id ?? `${v.route}:${v.lat}:${v.lon}`;
        activeIds.add(id);
        const latLng: [number, number] = [v.lat, v.lon];
        const existing = markers.get(id);
        if (!existing) {
          const marker = L.marker(latLng, {
            icon: busDivIcon(L, v),
            zIndexOffset: 800,
          });
          marker.addTo(map);
          markers.set(id, {
            marker,
            lat: v.lat,
            lon: v.lon,
            route: v.route,
            bearing: v.bearing,
          });
          continue;
        }

        const entry = existing;
        if (
          entry.route !== v.route ||
          entry.bearing !== v.bearing
        ) {
          entry.marker.setIcon(busDivIcon(L, v));
          entry.route = v.route;
          entry.bearing = v.bearing;
        }
        const from: [number, number] = [entry.lat, entry.lon];
        const to = latLng;
        if (from[0] === to[0] && from[1] === to[1]) continue;
        const marker = entry.marker;
        const start = performance.now();
        const step = (t: number) => {
          const p = Math.min(1, (t - start) / ANIM_MS);
          const ease = p * (2 - p);
          const lat = from[0] + (to[0] - from[0]) * ease;
          const lon = from[1] + (to[1] - from[1]) * ease;
          marker.setLatLng([lat, lon]);
          if (p < 1) {
            animRef.current = requestAnimationFrame(step);
          } else {
            entry.lat = v.lat;
            entry.lon = v.lon;
          }
        };
        animRef.current = requestAnimationFrame(step);
      }

      for (const [id, entry] of markers) {
        if (!activeIds.has(id)) {
          entry.marker.remove();
          markers.delete(id);
        }
      }
    })();

    return () => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    };
  }, [vehicles, hidden, soloRoute]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      routeLayersRef.current.clear();
      busMarkersRef.current.clear();
    };
  }, []);

  return (
    <div
      class="network-map-host"
      ref={hostRef}
      aria-label="SIM express network map"
      role="application"
    />
  );
}