import { NETWORK_MAP_INITIAL_BOUNDS, NETWORK_MAP_MAX_BOUNDS } from "@config/network-map";
import { isInNycServiceArea } from "@config/nyc-area";
import { readUserLocation, saveUserLocation } from "../lib/user-location";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "preact/compat";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { ensureLeafletCss } from "../lib/leaflet-css";
import { titleCaseMtaLabel } from "../lib/mta-label";
import {
  addLightBasemapTiles,
  addZoomControl,
  readNetworkMapUrlZoom,
} from "../lib/leaflet-basemap";
import {
  buildNetworkStopClusters,
  stopMarkersVisible,
  type NetworkStopCluster,
} from "../lib/network-map-stop-clusters";
import type { CompactNetworkVehicle, NetworkMapData } from "../lib/types";

const STOP_MARKER_SIZE = 44;
const STOP_MARKER_ANCHOR = STOP_MARKER_SIZE / 2;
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
};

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
    onMapPress,
  }: {
    data: NetworkMapData;
    vehicles: CompactNetworkVehicle[];
    hidden: Set<string>;
    selectedBusId: string | null;
    onStopPick: (
      stop: Pick<NetworkStopCluster, "key" | "name" | "stopIds">,
      opener: HTMLButtonElement,
    ) => void;
    onBusPick: (vehicle: CompactNetworkVehicle) => void;
    onMapPress: () => void;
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
  const stopMarkersRef = useRef<Map<string, import("leaflet").Marker>>(new Map());
  const clustersRef = useRef<NetworkStopCluster[]>([]);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const animRef = useRef<number | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const onStopPickRef = useRef(onStopPick);
  const onBusPickRef = useRef(onBusPick);
  const onMapPressRef = useRef(onMapPress);
  onStopPickRef.current = onStopPick;
  onBusPickRef.current = onBusPick;
  onMapPressRef.current = onMapPress;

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
        userMarkerRef.current = addNetworkUserDot(L, map, lat, lon);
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
          minZoom: 9,
          maxBounds: NETWORK_MAP_MAX_BOUNDS,
        });
        mapRef.current = map;
        const bounds = L.latLngBounds(NETWORK_MAP_INITIAL_BOUNDS);
        const stored = readUserLocation();
        const initialLocation = stored && isInNycServiceArea(stored.lat, stored.lon) ? stored : null;
        const urlZoom = readNetworkMapUrlZoom();
        let initialViewSet = false;
        const recordView = () => {
          const center = map.getCenter();
          host.dataset.mapLat = String(center.lat);
          host.dataset.mapLon = String(center.lng);
          host.dataset.mapZoom = String(map.getZoom());
        };
        const sizeMap = () => {
          if (!host.clientWidth || !host.clientHeight) return;
          map.invalidateSize({ pan: false });
          if (initialViewSet) return;
          initialViewSet = true;
          if (initialLocation) {
            map.setView([initialLocation.lat, initialLocation.lon], urlZoom ?? 13);
            userMarkerRef.current = addNetworkUserDot(L, map, initialLocation.lat, initialLocation.lon);
          } else if (urlZoom !== null) {
            map.setView(bounds.getCenter(), urlZoom);
          } else {
            map.fitBounds(bounds, { padding: [12, 12], maxZoom: 13 });
          }
          recordView();
        };

        map.setView(bounds.getCenter(), 11);
        map.on("moveend", recordView);
        sizeMap();
        const observer = new ResizeObserver(sizeMap);
        observer.observe(host);
        resizeObserverRef.current = observer;

        addLightBasemapTiles(L, map);
        addZoomControl(L, map);
        if (!initialLocation && urlZoom === null && navigator.permissions && navigator.geolocation) {
          void navigator.permissions.query({ name: "geolocation" }).then((permission) => {
            if (permission.state !== "granted" || mapRef.current !== map) return;
            navigator.geolocation.getCurrentPosition(({ coords }) => {
              const { latitude, longitude } = coords;
              if (mapRef.current !== map || !isInNycServiceArea(latitude, longitude)) return;
              initialViewSet = true;
              saveUserLocation(latitude, longitude);
              userMarkerRef.current?.remove();
              userMarkerRef.current = addNetworkUserDot(L, map, latitude, longitude);
              map.setView([latitude, longitude], 13);
            }, () => undefined, { maximumAge: 60_000, timeout: 2_500 });
          }).catch(() => undefined);
        }
        map.on("click", () => onMapPressRef.current());
        map.on("zoomend", () => {
          (map as import("leaflet").Map & { __syncStops?: () => void }).__syncStops?.();
        });
      }

      const map = mapRef.current;
      if (cancelled) return;
      const routeLayers = routeLayersRef.current;

      for (const [shortName, route] of Object.entries(data.routes)) {
        let entry = routeLayers.get(shortName);
        if (!entry) {
          const group = L.layerGroup().addTo(map);
          entry = { group, lineLayers: [] };
          routeLayers.set(shortName, entry);
        } else {
          entry.group.clearLayers();
          entry.lineLayers = [];
        }

        const color = routeMapColor(shortName);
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
        }
      }

      stopMarkersRef.current.forEach((marker) => marker.remove());
      stopMarkersRef.current.clear();
      clustersRef.current = buildNetworkStopClusters(data);
      for (const cluster of clustersRef.current) {
        const name = titleCaseMtaLabel(cluster.name);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "network-stop-marker__button";
        button.tabIndex = 0;
        button.setAttribute("aria-label", [name, ...cluster.routes].join(", "));
        const visibleDot = document.createElement("span");
        visibleDot.className = "network-stop-marker__dot";
        visibleDot.setAttribute("aria-hidden", "true");
        button.append(visibleDot);

        const dot = L.marker([cluster.lat, cluster.lon], {
          icon: L.divIcon({
            className: "network-stop-marker",
            html: button,
            iconSize: [STOP_MARKER_SIZE, STOP_MARKER_SIZE],
            iconAnchor: [STOP_MARKER_ANCHOR, STOP_MARKER_ANCHOR],
          }),
          keyboard: false,
          zIndexOffset: 100,
        });
        button.addEventListener("click", (event) => {
          L.DomEvent.stopPropagation(event);
          dot.closeTooltip();
          onStopPickRef.current(cluster, button);
        });
        button.addEventListener("focus", () => {
          map.panInside(dot.getLatLng(), {
            padding: [STOP_MARKER_ANCHOR, STOP_MARKER_ANCHOR],
            animate: false,
          });
          dot.openTooltip();
        });
        button.addEventListener("blur", () => dot.closeTooltip());

        const tooltip = document.createElement("span");
        tooltip.textContent = name;
        dot.bindTooltip(tooltip, {
          direction: "top",
          offset: [0, -8],
          opacity: 0.95,
          className: "network-stop-tooltip",
        });
        stopMarkersRef.current.set(cluster.key, dot);
      }
      syncStopMarkerVisibility(map);

      function syncStopMarkerVisibility(m: import("leaflet").Map) {
        const total = Object.keys(data.routes).length;
        const show = stopMarkersVisible(
          m.getZoom(),
          total,
          hiddenRef.current.size,
        );
        for (const cluster of clustersRef.current) {
          const marker = stopMarkersRef.current.get(cluster.key);
          if (!marker) continue;
          const routeVisible = cluster.routes.some(
            (r) => !hiddenRef.current.has(r),
          );
          const onMap = m.hasLayer(marker);
          if (show && routeVisible) {
            if (!onMap) marker.addTo(m);
          } else if (onMap) {
            marker.remove();
          }
        }
      }
      (map as import("leaflet").Map & { __syncStops?: () => void }).__syncStops =
        () => syncStopMarkerVisibility(map);

      syncStopMarkerVisibility(map);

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
      if (off) {
        map.removeLayer(entry.group);
        continue;
      }
      if (!map.hasLayer(entry.group)) entry.group.addTo(map);
      for (const line of entry.lineLayers) line.setStyle({ opacity: lineOpacity });
    }
    const sync = (map as import("leaflet").Map & { __syncStops?: () => void })
      .__syncStops;
    sync?.();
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
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      routeLayersRef.current.clear();
      busMarkersRef.current.clear();
      stopMarkersRef.current.clear();
      clustersRef.current = [];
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

function addNetworkUserDot(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  lat: number,
  lon: number,
) {
  return L.circleMarker([lat, lon], {
    className: "network-user-location",
    radius: 7,
    color: "#0039a6",
    weight: 3,
    fillColor: "#5b9fff",
    fillOpacity: 0.95,
  }).addTo(map);
}

export default NetworkMap;