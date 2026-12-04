import { useEffect, useRef, useState } from "preact/hooks";
import { routeMapColor } from "@config/route-palette";
import { pointerBearingFromRouteShape } from "../lib/bus-route-bearing";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { fetchNetworkMapBundle, fetchNetworkVehicles } from "../lib/api";
import { createNetworkMaplibre } from "../lib/network-map-maplibre";
import type { CompactNetworkVehicle, NearbySimStop, NetworkMapData } from "../lib/types";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { IconMaximize } from "./ui/Icons";
import maplibregl from "maplibre-gl";
import type { Map as MlMap } from "maplibre-gl";

const POLL_MS = 30_000;
const DESKTOP_QUERY = "(min-width: 1024px)";

function busMarkerEl(
  v: CompactNetworkVehicle,
  pointerBearing: number | null,
): HTMLElement {
  const el = document.createElement("div");
  el.className = "bus-marker bus-marker--strip";
  el.innerHTML = buildNetworkBusMarkerHtml({
    routeShort: v.route,
    color: routeMapColor(v.route),
    bearing: pointerBearing,
  });
  return el;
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

function focusStripMap(
  map: MlMap,
  userLat?: number | null,
  userLon?: number | null,
) {
  if (
    userLat != null &&
    userLon != null &&
    Number.isFinite(userLat) &&
    Number.isFinite(userLon)
  ) {
    map.jumpTo({ center: [userLon, userLat], zoom: 14 });
    return;
  }
  map.jumpTo({ center: [-74.05, 40.62], zoom: 10 });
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
  const mapRef = useRef<MlMap | null>(null);
  const handleRef = useRef<ReturnType<typeof createNetworkMaplibre> | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const viewSetRef = useRef(false);
  const desktopMap = useDesktopMap();

  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [linesData, setLinesData] = useState<
    import("../lib/types").NetworkMapLinesPayload | null
  >(null);
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);

  useEffect(() => {
    void fetchNetworkMapBundle()
      .then(({ map, lines }) => {
        setMapData(map);
        setLinesData(lines);
      })
      .catch(() => {
        setMapData(null);
        setLinesData(null);
      });
  }, []);

  useVisiblePolling(async () => {
    const payload = await fetchNetworkVehicles();
    setVehicles(payload.vehicles);
  }, POLL_MS);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;

    if (!handleRef.current) {
      const handle = createNetworkMaplibre(host, {
        interactive: desktopMap,
        navigationControl: false,
      });
      handleRef.current = handle;
      mapRef.current = handle.map;
      handle.map.on("load", () => {
        handle.map.resize();
        host.dataset.mapLines = "maplibre";
      });
    }

    const handle = handleRef.current;
    const map = handle.map;
    handle.map.resize();

    const interactive = desktopMap;
    if (interactive) {
      map.scrollZoom.enable();
      map.boxZoom.enable();
      map.dragPan.enable();
      map.dragRotate.disable();
      map.keyboard.enable();
      map.doubleClickZoom.enable();
      map.touchZoomRotate.enable();
    } else {
      map.scrollZoom.disable();
      map.boxZoom.disable();
      map.dragPan.disable();
      map.keyboard.disable();
      map.doubleClickZoom.disable();
      map.touchZoomRotate.disable();
    }

    if (linesData) {
      handle.setGeometry(linesData);
    }

    if (!viewSetRef.current) {
      focusStripMap(map, userLat, userLon);
      viewSetRef.current = true;
    } else if (userLat != null && userLon != null) {
      map.jumpTo({
        center: [userLon, userLat],
        zoom: Math.max(map.getZoom(), 13),
      });
    }

    const liveKeys = new Set<string>();

    if (userLat != null && userLon != null) {
      const youKey = "__you__";
      liveKeys.add(youKey);
      let you = markersRef.current.get(youKey);
      if (!you) {
        const el = document.createElement("div");
        el.style.width = "18px";
        el.style.height = "18px";
        el.style.borderRadius = "50%";
        el.style.border = "3px solid #ffffff";
        el.style.background = "#0b1f3d";
        you = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([userLon, userLat])
          .addTo(map);
        markersRef.current.set(youKey, you);
      } else {
        you.setLngLat([userLon, userLat]);
      }
    }

    for (const stop of stops ?? []) {
      const key = `stop-${stop.stopId}`;
      liveKeys.add(key);
      let marker = markersRef.current.get(key);
      if (!marker) {
        const el = document.createElement("div");
        el.style.width = "10px";
        el.style.height = "10px";
        el.style.borderRadius = "50%";
        el.style.border = "2px solid #0039a6";
        el.style.background = "#ffffff";
        marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([stop.lon, stop.lat])
          .addTo(map);
        markersRef.current.set(key, marker);
      }
    }

    for (const v of vehicles) {
      const key = v.id ?? `${v.route}-${v.lat}-${v.lon}`;
      liveKeys.add(key);
      const pointerBearing = pointerBearingFromRouteShape(
        v.lat,
        v.lon,
        v.route,
        v.directionId,
        linesData?.directionShapes,
      );
      let marker = markersRef.current.get(key);
      if (!marker) {
        marker = new maplibregl.Marker({
          element: busMarkerEl(v, pointerBearing),
          anchor: "center",
        })
          .setLngLat([v.lon, v.lat])
          .addTo(map);
        markersRef.current.set(key, marker);
      } else {
        marker.setLngLat([v.lon, v.lat]);
        marker.getElement().innerHTML = buildNetworkBusMarkerHtml({
          routeShort: v.route,
          color: routeMapColor(v.route),
          bearing: pointerBearing,
        });
      }
    }

    for (const [key, marker] of markersRef.current) {
      if (!liveKeys.has(key)) {
        marker.remove();
        markersRef.current.delete(key);
      }
    }

    return () => {
      cancelled = true;
      void cancelled;
    };
  }, [userLat, userLon, stops, vehicles, desktopMap, mapData, linesData]);

  useEffect(() => {
    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
      mapRef.current = null;
      markersRef.current.clear();
    };
  }, []);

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