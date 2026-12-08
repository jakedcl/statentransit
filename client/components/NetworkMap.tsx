import { isInNycServiceArea } from "@config/nyc-area";
import {
  readUserLocation,
  saveUserLocation,
  type StoredUserLocation,
} from "../lib/user-location";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "preact/compat";
import { routeMapColor } from "@config/route-palette";
import {
  pointerBearingFromRouteShape,
  type RouteDirectionShapes,
} from "../lib/bus-route-bearing";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { readNetworkMapUrlZoom } from "../lib/leaflet-basemap";
import { titleCaseMtaLabel } from "../lib/mta-label";
import {
  buildNetworkStopClusters,
  resolveStopClusterByKey,
  type NetworkStopCluster,
} from "../lib/network-map-stop-clusters";
import {
  createNetworkMaplibre,
  fitMapToRouteShapes,
  networkMapFitBounds,
  pickNetworkStopAt,
  recordMapView,
} from "../lib/network-map-maplibre";
import type {
  CompactNetworkVehicle,
  NetworkMapData,
  NetworkMapLinesPayload,
} from "../lib/types";
import type { Map as MlMap } from "maplibre-gl";
import maplibregl from "maplibre-gl";

const ANIM_MS = 1000;

function reduceMotionPreferred(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function vehicleKey(v: CompactNetworkVehicle): string {
  return v.id ?? `${v.route}:${v.lat}:${v.lon}`;
}

function busMarkerEl(
  v: CompactNetworkVehicle,
  selected: boolean,
  faded: boolean,
  pointerBearing: number | null,
): HTMLElement {
  const el = document.createElement("div");
  el.className = "bus-marker bus-marker--clickable";
  el.classList.toggle("bus-marker--faded", faded);
  el.innerHTML = buildNetworkBusMarkerHtml({
    routeShort: v.route,
    color: routeMapColor(v.route),
    bearing: pointerBearing,
    selected,
  });
  return el;
}

export type NetworkMapHandle = {
  panTo: (lat: number, lon: number, zoom?: number) => void;
  setUserLocation: (lat: number, lon: number) => void;
  clearUserLocation: () => void;
};

const NetworkMap = forwardRef(function NetworkMap(
  {
    data,
    lines,
    initialViewReady = false,
    initialSavedLocation = null,
    initialUrlZoom = null,
    fitRouteId = null,
    hostClass = "map-page__map network-map-host",
    ariaLabel = "SIM express network map",
    vehicles,
    selectedRoute,
    selectedBusId,
    onStopPick,
    onBusPick,
    onRoutePick,
    onMapPress,
  }: {
    data: NetworkMapData;
    lines: NetworkMapLinesPayload;
    initialViewReady?: boolean;
    initialSavedLocation?: StoredUserLocation | null;
    initialUrlZoom?: number | null;
    /** When set, fits bounds to this route’s shapes on first paint (route detail map). */
    fitRouteId?: string | null;
    hostClass?: string;
    ariaLabel?: string;
    vehicles: CompactNetworkVehicle[];
    /** Drawn at full color on top of the faded network. */
    selectedRoute: string | null;
    selectedBusId: string | null;
    onStopPick: (
      stop: Pick<NetworkStopCluster, "key" | "name" | "stopIds">,
      opener: HTMLElement | null,
    ) => void;
    onBusPick: (vehicle: CompactNetworkVehicle) => void;
    /** Routes under a tapped line, in legend order. */
    onRoutePick?: (routes: string[]) => void;
    onMapPress: () => void;
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const mapHandleRef = useRef<ReturnType<typeof createNetworkMaplibre> | null>(
    null,
  );
  const busMarkersRef = useRef<
    Map<
      string,
      {
        marker: maplibregl.Marker;
        lat: number;
        lon: number;
        route: string;
        pointerBearing: number | null;
        selected: boolean;
        faded: boolean;
        vehicle: CompactNetworkVehicle;
      }
    >
  >(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const clustersRef = useRef<NetworkStopCluster[]>([]);
  const clusterByKeyRef = useRef<Map<string, NetworkStopCluster>>(new Map());
  const directionShapesRef = useRef<RouteDirectionShapes | undefined>(
    lines.directionShapes,
  );
  directionShapesRef.current = lines.directionShapes;
  const animRef = useRef<number | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const initialViewAppliedRef = useRef(false);
  const onStopPickRef = useRef(onStopPick);
  const onBusPickRef = useRef(onBusPick);
  const onRoutePickRef = useRef(onRoutePick);
  const onMapPressRef = useRef(onMapPress);
  onStopPickRef.current = onStopPick;
  onBusPickRef.current = onBusPick;
  onRoutePickRef.current = onRoutePick;
  onMapPressRef.current = onMapPress;

  useImperativeHandle(ref, () => ({
    panTo(lat: number, lon: number, zoom = 14) {
      const map = mapRef.current;
      if (!map) return;
      map.easeTo({
        center: [lon, lat],
        zoom,
        duration: reduceMotionPreferred() ? 0 : 300,
      });
    },
    setUserLocation(lat: number, lon: number) {
      const map = mapRef.current;
      if (!map) return;
      userMarkerRef.current?.remove();
      userMarkerRef.current = addNetworkUserDot(map, lat, lon);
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

    const pickByKey = (key: string): boolean => {
      const cluster =
        clusterByKeyRef.current.get(key) ??
        resolveStopClusterByKey(clustersRef.current, key);
      if (!cluster) return false;
      onStopPickRef.current(
        {
          key: cluster.key,
          name: titleCaseMtaLabel(cluster.name),
          stopIds: cluster.stopIds,
        },
        hostRef.current,
      );
      return true;
    };

    if (!mapHandleRef.current) {
      let handle: ReturnType<typeof createNetworkMaplibre>;
      try {
        handle = createNetworkMaplibre(host, {
          onStopKeyPick: pickByKey,
          onRouteLinePick: (routes) => {
            if (onRoutePickRef.current) onRoutePickRef.current(routes);
            else onMapPressRef.current();
          },
          onMapClick: () => onMapPressRef.current(),
          onMoveEnd: () => {
            if (mapRef.current) recordMapView(host, mapRef.current);
          },
        });
      } catch (error) {
        const msg =
          error instanceof Error ? error.message : "Map could not start";
        host.dataset.mapError = msg;
        setInitError("Map could not start. Try refreshing this page.");
        return;
      }
      handle.map.on("error", (e) => {
        if (cancelled) return;
        const msg = e.error?.message ?? "Map error";
        host.dataset.mapError = msg;
        setInitError("Map hit a display error. Try refreshing this page.");
      });
      mapHandleRef.current = handle;
      mapRef.current = handle.map;
      (
        host as HTMLDivElement & {
          __maplibreMap?: MlMap;
          __pickNetworkStopAt?: typeof pickNetworkStopAt;
        }
      ).__maplibreMap = handle.map;
      (
        host as HTMLDivElement & {
          __tapStopAt?: (lat: number, lon: number) => boolean;
        }
      ).__tapStopAt = (lat, lon) => {
        let best: NetworkStopCluster | null = null;
        let bestD = (40 / 111_000) ** 2;
        for (const c of clustersRef.current) {
          const d = (c.lat - lat) ** 2 + (c.lon - lon) ** 2;
          if (d <= bestD) {
            bestD = d;
            best = c;
          }
        }
        if (best) {
          pickByKey(best.key);
          return true;
        }
        return pickNetworkStopAt(map, lat, lon, pickByKey);
      };

      const map = handle.map;
      const sizeMap = () => {
        map.resize();
      };
      if (map.loaded()) sizeMap();
      else map.once("load", sizeMap);
      const observer = new ResizeObserver(sizeMap);
      observer.observe(host);
      resizeObserverRef.current = observer;

      if (!fitRouteId && !readUserLocation() && readNetworkMapUrlZoom() === null) {
        if (navigator.permissions && navigator.geolocation) {
          void navigator.permissions
            .query({ name: "geolocation" })
            .then((permission) => {
              if (permission.state !== "granted" || mapRef.current !== map) return;
              navigator.geolocation.getCurrentPosition(
                ({ coords }) => {
                  const { latitude, longitude } = coords;
                  if (
                    mapRef.current !== map ||
                    !isInNycServiceArea(latitude, longitude)
                  )
                    return;
                  saveUserLocation(latitude, longitude);
                  userMarkerRef.current?.remove();
                  userMarkerRef.current = addNetworkUserDot(
                    map,
                    latitude,
                    longitude,
                  );
                  map.jumpTo({ center: [longitude, latitude], zoom: 13 });
                  recordMapView(host, map);
                },
                () => undefined,
                { maximumAge: 60_000, timeout: 2_500 },
              );
            })
            .catch(() => undefined);
        }
      }
    }

    clustersRef.current = buildNetworkStopClusters(data);
    clusterByKeyRef.current = new Map(
      clustersRef.current.map((c) => [c.key, c]),
    );
    const handle = mapHandleRef.current;
    if (cancelled || !handle) return;

    handle.setGeometry(lines);

    const tryApplyInitialView = () => {
      const hostEl = hostRef.current;
      if (
        !hostEl ||
        !initialViewReady ||
        initialViewAppliedRef.current ||
        cancelled
      )
        return;
      const map = handle.map;
      const stored = initialSavedLocation ?? readUserLocation();
      const initialLocation =
        stored && isInNycServiceArea(stored.lat, stored.lon) ? stored : null;
      const urlZoom = initialUrlZoom ?? readNetworkMapUrlZoom();
      const run = () => {
        if (initialViewAppliedRef.current || cancelled) return;
        if (fitRouteId) {
          const fitted = fitMapToRouteShapes(
            map,
            fitRouteId,
            lines.directionShapes,
          );
          if (!fitted) networkMapFitBounds(map, 24, 14);
          if (initialLocation) {
            userMarkerRef.current = addNetworkUserDot(
              map,
              initialLocation.lat,
              initialLocation.lon,
            );
          }
          initialViewAppliedRef.current = true;
          hostEl.dataset.mapInit = "route";
          recordMapView(hostEl, map);
          return;
        }
        if (initialLocation) {
          map.jumpTo({
            center: [initialLocation.lon, initialLocation.lat],
            zoom: urlZoom ?? 13,
          });
          userMarkerRef.current = addNetworkUserDot(
            map,
            initialLocation.lat,
            initialLocation.lon,
          );
        } else if (urlZoom !== null) {
          networkMapFitBounds(map);
          map.setZoom(urlZoom);
        } else {
          networkMapFitBounds(map);
        }
        initialViewAppliedRef.current = true;
        hostEl.dataset.mapInit = initialLocation
          ? "saved"
          : urlZoom !== null
            ? "url"
            : "fit";
        recordMapView(hostEl, map);
      };
      if (map.loaded()) run();
      else map.once("load", run);
    };
    tryApplyInitialView();

    return () => {
      cancelled = true;
    };
  }, [
    data,
    lines,
    initialViewReady,
    initialSavedLocation,
    initialUrlZoom,
    fitRouteId,
  ]);

  useEffect(() => {
    mapHandleRef.current?.setSelectedRoute(selectedRoute);
  }, [selectedRoute, data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const markers = busMarkersRef.current;
    const activeIds = new Set<string>();
    const reduceMotion = reduceMotionPreferred();

    for (const v of vehicles) {
      const id = vehicleKey(v);
      activeIds.add(id);
      const selected = selectedBusId === id;
      const faded = selectedRoute !== null && v.route !== selectedRoute;
      const pointerBearing = pointerBearingFromRouteShape(
        v.lat,
        v.lon,
        v.route,
        v.directionId,
        directionShapesRef.current,
      );
      const existing = markers.get(id);
      if (!existing) {
        const el = busMarkerEl(v, selected, faded, pointerBearing);
        const marker = new maplibregl.Marker({
          element: el,
          anchor: "center",
        })
          .setLngLat([v.lon, v.lat])
          .addTo(map);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onBusPickRef.current(markers.get(id)?.vehicle ?? v);
        });
        markers.set(id, {
          marker,
          lat: v.lat,
          lon: v.lon,
          route: v.route,
          pointerBearing,
          selected,
          faded,
          vehicle: v,
        });
        continue;
      }

      const entry = existing;
      entry.vehicle = v;
      if (entry.faded !== faded) {
        entry.marker.getElement().classList.toggle("bus-marker--faded", faded);
        entry.faded = faded;
      }
      if (
        entry.route !== v.route ||
        entry.pointerBearing !== pointerBearing ||
        entry.selected !== selected
      ) {
        entry.marker.getElement().innerHTML = buildNetworkBusMarkerHtml({
          routeShort: v.route,
          color: routeMapColor(v.route),
          bearing: pointerBearing,
          selected,
        });
        entry.route = v.route;
        entry.pointerBearing = pointerBearing;
        entry.selected = selected;
      }
      const from: [number, number] = [entry.lon, entry.lat];
      const to: [number, number] = [v.lon, v.lat];
      if (from[0] === to[0] && from[1] === to[1]) continue;
      const marker = entry.marker;
      if (reduceMotion) {
        marker.setLngLat(to);
        entry.lat = v.lat;
        entry.lon = v.lon;
        continue;
      }
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - start) / ANIM_MS);
        const lon = from[0] + (to[0] - from[0]) * p;
        const lat = from[1] + (to[1] - from[1]) * p;
        marker.setLngLat([lon, lat]);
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

    return () => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    };
  }, [vehicles, selectedRoute, selectedBusId]);

  useEffect(() => {
    return () => {
      mapHandleRef.current?.destroy();
      mapHandleRef.current = null;
      mapRef.current = null;
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      busMarkersRef.current.clear();
      clustersRef.current = [];
      clusterByKeyRef.current.clear();
      userMarkerRef.current = null;
    };
  }, []);

  if (initError) {
    return (
      <div class="map-page__map network-map-host map-page__map--error">
        <p class="state-friendly map-page__error map-page__error--overlay" role="alert">
          {initError}
        </p>
      </div>
    );
  }

  return (
    <div
      class={hostClass}
      ref={hostRef}
      aria-label={ariaLabel}
      role="application"
    />
  );
});

function addNetworkUserDot(map: MlMap, lat: number, lon: number) {
  const el = document.createElement("div");
  el.className = "network-user-location";
  el.setAttribute("aria-hidden", "true");
  el.style.width = "14px";
  el.style.height = "14px";
  el.style.borderRadius = "50%";
  el.style.border = "3px solid #0039a6";
  el.style.background = "#5b9fff";
  el.style.boxSizing = "border-box";
  return new maplibregl.Marker({ element: el, anchor: "center" })
    .setLngLat([lon, lat])
    .addTo(map);
}

export default NetworkMap;