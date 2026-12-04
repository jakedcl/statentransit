import { useEffect, useRef, useState } from "preact/hooks";
import { routeMapColor } from "@config/route-palette";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { ensureLeafletCss } from "../lib/leaflet-css";
import {
  addLightBasemapTiles,
  clampMapToServiceArea,
  setInitialMapView,
} from "../lib/leaflet-basemap";
import { fetchNetworkMap, fetchNetworkVehicles } from "../lib/api";
import { syncNetworkRouteLines, type NetworkLineLayers } from "../lib/network-map-lines";
import type { CompactNetworkVehicle, NearbySimStop, NetworkMapData } from "../lib/types";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { IconMaximize } from "./ui/Icons";

const POLL_MS = 30_000;
const BUS_MARKER_SIZE = 22;
const BUS_MARKER_ANCHOR = BUS_MARKER_SIZE / 2;
const DESKTOP_QUERY = "(min-width: 1024px)";

function busDivIcon(L: typeof import("leaflet"), v: CompactNetworkVehicle) {
  const color = routeMapColor(v.route);
  return L.divIcon({
    className: "bus-marker bus-marker--strip",
    html: buildNetworkBusMarkerHtml({
      routeShort: v.route,
      color,
      bearing: v.bearing,
    }),
    iconSize: [BUS_MARKER_SIZE, BUS_MARKER_SIZE],
    iconAnchor: [BUS_MARKER_ANCHOR, BUS_MARKER_ANCHOR],
  });
}

function useDesktopMap(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia(DESKTOP_QUERY).matches
      : false,
  );
  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

export function ArrivalsMapStrip({
  userLat,
  userLon,
  stops,
}: {
  userLat?: number | null;
  userLon?: number | null;
  stops?: NearbySimStop[];
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const markersRef = useRef<Map<string, import("leaflet").Layer>>(new Map());
  const viewSetRef = useRef(false);
  const lineArtRef = useRef<NetworkLineLayers | null>(null);
  const desktopMap = useDesktopMap();

  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);

  useEffect(() => {
    void fetchNetworkMap()
      .then(setMapData)
      .catch(() => setMapData(null));
  }, []);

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
          attributionControl: true,
          dragging: desktopMap,
          scrollWheelZoom: desktopMap,
          doubleClickZoom: desktopMap,
          boxZoom: desktopMap,
          keyboard: desktopMap,
        });
        mapRef.current = map;
        addLightBasemapTiles(L, map);
        clampMapToServiceArea(L, map);
        map.attributionControl.setPosition("bottomright");
      } else {
        const map = mapRef.current;
        if (desktopMap) {
          map.dragging.enable();
          map.scrollWheelZoom.enable();
          map.doubleClickZoom.enable();
          map.boxZoom.enable();
          map.keyboard.enable();
        } else {
          map.dragging.disable();
          map.scrollWheelZoom.disable();
          map.doubleClickZoom.disable();
          map.boxZoom.disable();
          map.keyboard.disable();
        }
      }

      const map = mapRef.current;
      map.invalidateSize();

      if (mapData) {
        lineArtRef.current?.clear();
        lineArtRef.current = syncNetworkRouteLines(L, map, mapData, new Set());
      }

      if (!viewSetRef.current) {
        setInitialMapView(map, {
          lat: userLat ?? undefined,
          lon: userLon ?? undefined,
          zoom: 14,
        });
        viewSetRef.current = true;
      } else if (userLat != null && userLon != null) {
        map.setView([userLat, userLon], Math.max(map.getZoom(), 13));
      }

      const liveKeys = new Set<string>();

      if (userLat != null && userLon != null) {
        const youKey = "__you__";
        liveKeys.add(youKey);
        let you = markersRef.current.get(youKey);
        if (!you) {
          you = L.circleMarker([userLat, userLon], {
            radius: 9,
            color: "#ffffff",
            weight: 3,
            fillColor: "#0b1f3d",
            fillOpacity: 1,
            interactive: false,
          }).addTo(map);
          markersRef.current.set(youKey, you);
        } else {
          (you as import("leaflet").CircleMarker).setLatLng([userLat, userLon]);
        }
      }

      for (const stop of stops ?? []) {
        const key = `stop-${stop.stopId}`;
        liveKeys.add(key);
        let layer = markersRef.current.get(key);
        if (!layer) {
          layer = L.circleMarker([stop.lat, stop.lon], {
            radius: 5,
            color: "#0039a6",
            weight: 2,
            fillColor: "#ffffff",
            fillOpacity: 1,
            interactive: false,
          }).addTo(map);
          markersRef.current.set(key, layer);
        }
      }

      for (const v of vehicles) {
        const key = v.id ?? `${v.route}-${v.lat}-${v.lon}`;
        liveKeys.add(key);
        let marker = markersRef.current.get(key);
        if (!marker) {
          marker = L.marker([v.lat, v.lon], {
            icon: busDivIcon(L, v),
            interactive: false,
          }).addTo(map);
          markersRef.current.set(key, marker);
        } else {
          (marker as import("leaflet").Marker).setLatLng([v.lat, v.lon]);
          (marker as import("leaflet").Marker).setIcon(busDivIcon(L, v));
        }
      }

      for (const [key, layer] of markersRef.current) {
        if (!liveKeys.has(key)) {
          layer.remove();
          markersRef.current.delete(key);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userLat, userLon, stops, vehicles, desktopMap, mapData]);

  return (
    <div class="arrivals-map-strip">
      <a
        href="/map"
        class="arrivals-map-strip__expand icon-btn"
        aria-label="Expand map"
      >
        <IconMaximize />
      </a>
      <div ref={hostRef} class="arrivals-map-strip__map" />
    </div>
  );
}