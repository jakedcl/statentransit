import { forwardRef, useEffect, useImperativeHandle, useRef } from "preact/compat";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { ensureLeafletCss } from "../lib/leaflet-css";
import type { CompactNetworkVehicle, NetworkMapData } from "../lib/types";

const BUS_MARKER_SIZE = 30;
const BUS_MARKER_ANCHOR = BUS_MARKER_SIZE / 2;
const ANIM_MS = 1000;

function reduceMotionPreferred(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function vehicleKey(v: CompactNetworkVehicle): string {
  return v.id ?? `${v.route}:${v.lat}:${v.lon}`;
}

function busDivIcon(
  L: typeof import("leaflet"),
  v: CompactNetworkVehicle,
  selected: boolean,
) {
  const color = routeMapColor(v.route);
  return L.divIcon({
    className: "bus-marker",
    html: buildNetworkBusMarkerHtml({
      routeShort: v.route,
      color,
      bearing: v.bearing,
      selected,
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

const SI_BOUNDS: [[number, number], [number, number]] = [
  [40.49, -74.26],
  [40.79, -73.93],
];

export type NetworkMapHandle = {
  panTo: (lat: number, lon: number, zoom?: number) => void;
  setUserLocation: (lat: number, lon: number) => void;
  clearUserLocation: () => void;
};

const NetworkMap = forwardRef(function NetworkMap(
  {
    data,
    vehicles,
    hidden,
    selectedBusId,
    onStopPick,
    onBusPick,
  }: {
    data: NetworkMapData;
    vehicles: CompactNetworkVehicle[];
    hidden: Set<string>;
    selectedBusId: string | null;
    onStopPick: (stop: { id: string; name: string }) => void;
    onBusPick: (vehicle: CompactNetworkVehicle) => void;
  },
  ref,
) {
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
        selected: boolean;
        vehicle: CompactNetworkVehicle;
      }
    >
  >(new Map());
  const userMarkerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const animRef = useRef<number | null>(null);
  const onStopPickRef = useRef(onStopPick);
  const onBusPickRef = useRef(onBusPick);
  onStopPickRef.current = onStopPick;
  onBusPickRef.current = onBusPick;

  useImperativeHandle(ref, () => ({
    panTo(lat: number, lon: number, zoom = 14) {
      mapRef.current?.setView([lat, lon], zoom, {
        animate: !reduceMotionPreferred(),
      });
    },
    setUserLocation(lat: number, lon: number) {
      void (async () => {
        const L = await import("leaflet");
        const map = mapRef.current;
        if (!map) return;
        userMarkerRef.current?.remove();
        const dot = L.circleMarker([lat, lon], {
          radius: 7,
          color: "#0039a6",
          weight: 3,
          fillColor: "#5b9fff",
          fillOpacity: 0.95,
        });
        dot.addTo(map);
        userMarkerRef.current = dot;
      })();
    },
    clearUserLocation() {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
    },
  }));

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
        L.control.zoom({ position: "bottomleft" }).addTo(map);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          className: "map-page__tiles",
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
            dot.on("click", () => onStopPickRef.current({ id: stopId, name }));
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
  }, [data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const routeLayers = routeLayersRef.current;

    for (const [shortName, entry] of routeLayers) {
      const off = hidden.has(shortName);
      const lineOpacity = off ? 0.12 : 0.9;
      const stopOpacity = off ? 0.2 : 0.92;
      if (off) {
        map.removeLayer(entry.group);
        continue;
      }
      if (!map.hasLayer(entry.group)) entry.group.addTo(map);
      for (const line of entry.lineLayers) line.setStyle({ opacity: lineOpacity });
      for (const stop of entry.stopLayers) {
        stop.setStyle({ fillOpacity: stopOpacity, opacity: stopOpacity });
      }
    }
  }, [hidden]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    void (async () => {
      const L = await import("leaflet");
      const markers = busMarkersRef.current;
      const activeIds = new Set<string>();
      const reduceMotion = reduceMotionPreferred();

      for (const v of vehicles) {
        if (hidden.has(v.route)) continue;
        const id = vehicleKey(v);
        activeIds.add(id);
        const latLng: [number, number] = [v.lat, v.lon];
        const selected = selectedBusId === id;
        const existing = markers.get(id);
        if (!existing) {
          const marker = L.marker(latLng, {
            icon: busDivIcon(L, v, selected),
            zIndexOffset: selected ? 900 : 800,
          });
          marker.on("click", () => onBusPickRef.current(v));
          marker.addTo(map);
          markers.set(id, {
            marker,
            lat: v.lat,
            lon: v.lon,
            route: v.route,
            bearing: v.bearing,
            selected,
            vehicle: v,
          });
          continue;
        }

        const entry = existing;
        entry.vehicle = v;
        if (
          entry.route !== v.route ||
          entry.bearing !== v.bearing ||
          entry.selected !== selected
        ) {
          entry.marker.setIcon(busDivIcon(L, v, selected));
          entry.marker.setZIndexOffset(selected ? 900 : 800);
          entry.route = v.route;
          entry.bearing = v.bearing;
          entry.selected = selected;
        }
        const from: [number, number] = [entry.lat, entry.lon];
        const to = latLng;
        if (from[0] === to[0] && from[1] === to[1]) continue;
        const marker = entry.marker;
        if (reduceMotion) {
          marker.setLatLng(to);
          entry.lat = v.lat;
          entry.lon = v.lon;
          continue;
        }
        const start = performance.now();
        const step = (t: number) => {
          const p = Math.min(1, (t - start) / ANIM_MS);
          const lat = from[0] + (to[0] - from[0]) * p;
          const lon = from[1] + (to[1] - from[1]) * p;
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
  }, [vehicles, hidden, selectedBusId]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      routeLayersRef.current.clear();
      busMarkersRef.current.clear();
      userMarkerRef.current = null;
    };
  }, []);

  return (
    <div
      class="map-page__map network-map-host"
      ref={hostRef}
      aria-label="SIM express network map"
      role="application"
    />
  );
});

export default NetworkMap;