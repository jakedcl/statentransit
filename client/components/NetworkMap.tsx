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
  type NetworkStopCluster,
} from "../lib/network-map-stop-clusters";
import { syncNetworkRouteLines, type NetworkLineLayers } from "../lib/network-map-lines";
import {
  syncNetworkStopDots,
  type NetworkStopLayers,
} from "../lib/network-map-stops-canvas";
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
      opener: HTMLElement | null,
    ) => void;
    onBusPick: (vehicle: CompactNetworkVehicle) => void;
    onMapPress: () => void;
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const lineArtRef = useRef<NetworkLineLayers | null>(null);
  const stopLayerRef = useRef<NetworkStopLayers | null>(null);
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
        (host as HTMLDivElement & { __leafletMap?: import("leaflet").Map }).__leafletMap =
          map;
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
      lineArtRef.current = syncNetworkRouteLines(L, map, data, hiddenRef.current);
      clustersRef.current = buildNetworkStopClusters(data);
      stopLayerRef.current = syncNetworkStopDots(
        L,
        map,
        clustersRef.current,
        data,
        hiddenRef.current,
        (cluster) => {
          onStopPickRef.current(
            {
              key: cluster.key,
              name: titleCaseMtaLabel(cluster.name),
              stopIds: cluster.stopIds,
            },
            hostRef.current,
          );
        },
      );
      (map as import("leaflet").Map & { __syncStops?: () => void }).__syncStops =
        () => stopLayerRef.current?.refresh();

    })();

    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !data) return;
    void (async () => {
      const L = await import("leaflet");
      lineArtRef.current = syncNetworkRouteLines(L, map, data, hidden);
      stopLayerRef.current = syncNetworkStopDots(
        L,
        map,
        clustersRef.current,
        data,
        hidden,
        (cluster) => {
          onStopPickRef.current(
            {
              key: cluster.key,
              name: titleCaseMtaLabel(cluster.name),
              stopIds: cluster.stopIds,
            },
            hostRef.current,
          );
        },
      );
      const sync = (map as import("leaflet").Map & { __syncStops?: () => void })
        .__syncStops;
      sync?.();
    })();
  }, [hidden, data]);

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
      lineArtRef.current?.clear();
      lineArtRef.current = null;
      stopLayerRef.current?.clear();
      stopLayerRef.current = null;
      busMarkersRef.current.clear();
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