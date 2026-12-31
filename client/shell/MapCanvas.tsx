import { distinctVehicles, matchesVehicle, vehicleKey } from "@config/arrival-identity";
import { createPortal } from "preact/compat";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { useLocation, useSearch } from "wouter";
import maplibregl from "maplibre-gl";
import type { Map as MlMap } from "maplibre-gl";
import { isInSimServiceArea } from "@config/sim-service-area";
import { DOWNTOWN_HUB } from "@config/downtown-hub.data";
import { NETWORK_VEHICLES_POLL_MS } from "@config/network-map";
import { sortSimRouteShortNames } from "@config/scope";
import {
  fetchGtfsGeoBundle,
  fetchNetworkMapBundle,
  fetchActiveRoutes,
  fetchNetworkVehicles,
  fetchRouteVehicles,
} from "../lib/api";
import { useAdaptiveInterval } from "../hooks/useAdaptiveInterval";
import { routeVehicleToCompact } from "../lib/route-vehicle-compact";
import { computeActiveRoutes, sameRouteSet } from "../lib/active-routes";
import {
  compassFromMtaBearing,
  pointerBearingFromRouteShape,
  type RouteDirectionShapes,
} from "../lib/bus-route-bearing";
import { buildNetworkBusMarkerHtml } from "../lib/bus-marker-html";
import { BUS_MARKER_POSITION_OFFSET_PX } from "../lib/bus-marker-anchor";
import {
  sortBusesByMarkerZIndex,
  busMarkerZIndex,
  USER_LOCATION_MARKER_Z_INDEX,
} from "../lib/bus-marker-z-order";
import {
  busMarkerDisplayContext,
  busMarkerIsIdle,
  busMarkerLabelColor,
  busMarkerRouteColor,
} from "../lib/bus-marker-style";
import { applyBusMarkerHostVars } from "../lib/sync-bus-marker-host-vars";
import { suppressNextHomeMapFocus } from "../lib/map-dismiss";
import { readNetworkMapUrlZoom } from "../lib/map-url-zoom";
import {
  createNetworkMaplibre,
  pickNetworkStopAt,
  recordMapView,
} from "../lib/network-map-maplibre";
import {
  createMapCamera,
  observeMapViewport,
  readMapPadding,
  cameraEaseMs,
  type MapCamera,
} from "../lib/map-viewport";
import {
  cameraPoseClose,
  cameraVisitKey,
  readCameraPose,
  readHomeCameraPose,
  saveCameraPose,
  saveHomeCameraPose,
} from "../lib/map-camera-memory";
import { claimHistoryVisit } from "../lib/history-visit";
import { nextRouteForLineTap } from "../lib/network-map-selection";
import {
  buildNetworkStopClusters,
  resolveStopClusterByKey,
  type NetworkStopCluster,
} from "../lib/network-map-stop-clusters";
import type {
  CompactNetworkVehicle,
  GtfsGeoBundle,
  NetworkMapData,
  NetworkMapLinesPayload,
} from "../lib/types";
import {
  anchoredLineChoicePosition,
  prefersDockedLineChoice,
} from "../lib/line-choice-layout";
import { isUserInitiatedMapEvent } from "../lib/map-user-gesture";
import { readUserLocation } from "../lib/user-location";
import { matchesFerryVehicle } from "@config/ferry-identity";
import {
  ferryLandingByStopId,
  nycferryEnabled,
  siferryEnabled,
} from "@config/multimodal-hubs";
import { agencyIdForMapReveal, agencyShownOnMap } from "@config/agencies";
import { stopPageHref } from "../lib/route-hrefs";
import {
  ferryTerminalAt,
  ferryVehicleAt,
  nycferryLayersReady,
  setNycferryVehicles,
  siferryLayersReady,
  siferryLine,
  syncNycferryLayers,
  syncSiferryLayers,
} from "../lib/ferry-layers";
import { fetchNycferryVehicles, type FerryVehicle } from "../lib/ferry-schedule";
import type { DeviceGps } from "./scene";
import { DESKTOP_QUERY, useSheet } from "./BottomSheet";
import { LinePicker } from "../components/LinePicker";
import { pop, reduceMotionPreferred, useLingering } from "../lib/motion";
import { addLineOverlaps, type OverlapLineFeature } from "@config/line-overlaps";
import { effectiveLineFilter, lineFilterPredicate } from "@config/line-filter";
import { useScene, type SceneState } from "./scene";
import { overlayTripFromScene } from "../lib/plan-trip-overlay";
import {
  favoritesModeActive,
  routeDisplayContext,
  stopMutedByFavorites,
} from "../lib/route-line-display";
import { useRouteFavorites } from "../lib/favorites";
import {
  filterNetworkLineFeatures,
  filterNetworkStopFeatures,
  filterNetworkVehicles,
  withDirectionDropOffs,
  withRouteDropOffs,
} from "../lib/map-travel-direction";
import { mapDirectionFilter } from "../lib/travel-direction-layer";
import { filterStopFeaturesByRoutes } from "../lib/map-line-filter";
import { attachFerryBoats } from "./ferry-boats-overlay";
import {
  attachTripOverlay,
  tripFrameKey,
  tripOverlayBounds,
  type TripOverlay,
} from "./trip-overlay";

function ferryAgencyOnMap(
  scene: {
    embedShowcase: boolean;
    showFerry: boolean;
    showNycFerry: boolean;
    selectedStopKey: string | null;
    selectedFerryVehicleId: string | null;
  },
  agencyId: "nyc-dot-siferry" | "nyc-ferry",
): boolean {
  if (scene.embedShowcase) return false;
  return agencyShownOnMap(
    agencyId,
    { showFerry: scene.showFerry, showNycFerry: scene.showNycFerry },
    agencyIdForMapReveal(scene.selectedStopKey, Boolean(scene.selectedFerryVehicleId)),
  );
}

/** After a route view (or one home network fit), do not re-fit the network when returning home. */
let suppressHomeNetworkRefit = false;

function mapPaddingReady(
  pad: Required<import("maplibre-gl").PaddingOptions>,
  host?: HTMLElement | null,
): boolean {
  if (typeof window === "undefined") return true;
  if (host?.closest(".shell--embed")) {
    return host.clientWidth >= 480;
  }
  if (window.matchMedia(DESKTOP_QUERY).matches) return pad.left >= 300;
  return pad.bottom >= 350;
}

/** Downtown hub preset: local radius fit (embed keeps full corridor fit with hub arrivals in sidebar). */
function homeShouldFrameHub(s: SceneState): boolean {
  if (s.embedShowcase) return false;
  if (!s.userLocation) return false;
  if (s.userLocationAtHub) return true;
  return false;
}

function homeHubRadiusMiles(): number {
  return DOWNTOWN_HUB.radiusMiles;
}

(
  window as unknown as {
    __buildNetworkStopClusters?: typeof buildNetworkStopClusters;
  }
).__buildNetworkStopClusters = buildNetworkStopClusters;

const ANIM_MS = 1000;
/** Long enough to land with the sheet spring. */
const SHEET_FOLLOW_MS = 320;
/** Schedule status changes slowly (and the API caches it): refresh it far less than buses. */
const ROUTE_STATUS_POLL_MS = 5 * 60_000;
/** Retry quickly after a transient vehicles miss instead of waiting for the 30s poll. */
const BUS_FAST_RETRY_MS = 2_500;
/** Buses loaded longer ago than this (laptop asleep, feed down) come off the map. */
const BUS_MAX_AGE_MS = 5 * 60_000;
/** Ignore visibility/focus churn right after mount (it stacks with the initial fetch). */
const BUS_MOUNT_VISIBILITY_GRACE_MS = 1_500;
const STOP_FOCUS_ZOOM = 15;

function renderBusMarkerOnElement(
  el: HTMLElement,
  v: CompactNetworkVehicle,
  selected: boolean,
  pointerBearing: number | null,
  displayCtx: ReturnType<typeof busMarkerDisplayContext>,
  zIndex: number,
): void {
  const color = busMarkerRouteColor(v.route, displayCtx);
  el.innerHTML = buildNetworkBusMarkerHtml({
    routeShort: v.route,
    color,
    labelColor: busMarkerLabelColor(color),
    bearing: pointerBearing,
    selected,
    idle: busMarkerIsIdle(v.route, displayCtx),
  });
  el.style.zIndex = String(zIndex);
  el.style.marginLeft = BUS_MARKER_POSITION_OFFSET_PX.x ? `${BUS_MARKER_POSITION_OFFSET_PX.x}px` : "";
  el.style.marginTop = BUS_MARKER_POSITION_OFFSET_PX.y ? `${BUS_MARKER_POSITION_OFFSET_PX.y}px` : "";
}

function busMarkerEl(
  v: CompactNetworkVehicle,
  selected: boolean,
  pointerBearing: number | null,
  displayCtx: ReturnType<typeof busMarkerDisplayContext>,
  zIndex: number,
): HTMLElement {
  const el = document.createElement("div");
  el.className = "bus-marker bus-marker--clickable";
  renderBusMarkerOnElement(el, v, selected, pointerBearing, displayCtx, zIndex);
  return el;
}

/** Upright map pin. Anchor it at "bottom": the tip is the bottom center of the element. */
function locationPinEl(className: string): HTMLElement {
  const el = document.createElement("div");
  el.className = `network-location-pin ${className}`;
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="0 0 32 40" width="32" height="40">
    <ellipse class="network-location-pin__ground" cx="16" cy="40" rx="6" ry="2" />
    <path class="network-location-pin__body" d="M16 40C16 40 29 26.4 29 15.5A13 13 0 0 0 3 15.5C3 26.4 16 40 16 40Z" />
    <circle class="network-location-pin__eye" cx="16" cy="15.5" r="5" />
  </svg>`;
  return el;
}

function pickPinEl(): HTMLElement {
  return locationPinEl("network-location-pick");
}

function customLocationPinEl(): HTMLElement {
  const el = locationPinEl("network-custom-location");
  const pulse = document.createElement("div");
  pulse.className = "network-location-pin__pulse";
  el.prepend(pulse);
  return el;
}

function userDotEl(): HTMLElement {
  const el = document.createElement("div");
  el.className = "network-user-location";
  el.setAttribute("aria-hidden", "true");
  const halo = document.createElement("div");
  halo.className = "network-user-location__halo";
  const cone = document.createElement("div");
  cone.className = "network-user-location__cone";
  cone.hidden = true;
  const dot = document.createElement("div");
  dot.className = "network-user-location__dot";
  el.append(halo, cone, dot);
  return el;
}

function syncUserLocationMarkerStacking(el: HTMLElement) {
  el.style.zIndex = String(USER_LOCATION_MARKER_Z_INDEX);
}

function syncUserDotHeading(el: HTMLElement, heading: number | null) {
  const cone = el.querySelector<HTMLElement>(".network-user-location__cone");
  if (!cone) return;
  if (heading == null) {
    cone.hidden = true;
    return;
  }
  cone.hidden = false;
  cone.style.transform = `rotate(${heading}deg)`;
}

function gpsDotPosition(deviceGps: DeviceGps | null, fallback: { lat: number; lon: number } | null) {
  if (deviceGps) return { lat: deviceGps.lat, lon: deviceGps.lon, heading: deviceGps.heading };
  if (fallback) return { lat: fallback.lat, lon: fallback.lon, heading: null as number | null };
  return null;
}

function syncNearbyRadius(
  handle: ReturnType<typeof createNetworkMaplibre> | null,
  path: string,
  scene: SceneState,
): void {
  if (!handle) return;
  const onHome = path === "/";
  const loc = scene.userLocation;
  const show =
    onHome &&
    Boolean(loc) &&
    !scene.locationPick &&
    scene.trip == null &&
    !scene.embedShowcase;
  const center = loc
    ? scene.userLocationIsCustom
      ? { lat: loc.lat, lon: loc.lon }
      : (gpsDotPosition(scene.deviceGps, loc) ?? loc)
    : null;
  handle.setNearbyRadius(show ? center : null, scene.arrivalsNearMiles);
}

function stopMarkerEl(): HTMLElement {
  const el = document.createElement("div");
  el.className = "scene-stop-marker";
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function stopPath(stopIds: string[]): string {
  const first = encodeURIComponent(stopIds[0] ?? "");
  return stopIds.length > 1
    ? `/stop/${first}?stops=${stopIds.map(encodeURIComponent).join(",")}`
    : `/stop/${first}`;
}

/** Drop-off stops are real map stops even when they are not in the boarding clusters. */
function stopPlaceFromMap(
  map: NetworkMapData | null,
  key: string,
): { key: string; lat: number; lon: number; stopIds: string[] } | undefined {
  if (!map) return undefined;
  const stopIds = key.split("+").filter((id) => map.stops[id]);
  if (!stopIds.length) return undefined;
  let lat = 0;
  let lon = 0;
  for (const id of stopIds) {
    const row = map.stops[id]!;
    lat += row[1];
    lon += row[2];
  }
  return { key, lat: lat / stopIds.length, lon: lon / stopIds.length, stopIds };
}

type BusEntry = {
  marker: maplibregl.Marker;
  lat: number;
  lon: number;
  route: string;
  pointerBearing: number | null;
  selected: boolean;
  /** Color + idle state the marker was drawn with (favorites mode and activity change it). */
  look: string;
  vehicle: CompactNetworkVehicle;
};

function busMarkerLook(route: string, displayCtx: ReturnType<typeof busMarkerDisplayContext>): string {
  return `${busMarkerRouteColor(route, displayCtx)}|${busMarkerIsIdle(route, displayCtx) ? 1 : 0}`;
}

/**
 * The one always-mounted map. Reads the scene, never owns selection state:
 * picks navigate, and the routed view puts the result back into the scene.
 */
export default function MapCanvas() {
  const scene = useScene();
  const { favoriteSet } = useRouteFavorites();
  const lineDisplay = useMemo(
    () =>
      routeDisplayContext(
        scene.activeRoutes,
        scene.showAllRouteColors,
        scene.showFavoritesOnly,
        favoriteSet,
        scene.selectedRoute,
        scene.embedShowcase,
        scene.lineFilter,
      ),
    [
      scene.activeRoutes,
      scene.showAllRouteColors,
      scene.showFavoritesOnly,
      favoriteSet,
      scene.selectedRoute,
      scene.embedShowcase,
      scene.lineFilter,
    ],
  );
  const sheet = useSheet();
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const [path, navigate] = useLocation();
  const search = useSearch();
  const [sheetHeaderHost, setSheetHeaderHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSheetHeaderHost(document.querySelector<HTMLElement>(".sheet__header"));
  }, [path, sheet.snap]);
  /** Planner full sheet: thin map strip cannot fit the chip clear of brand + (i). */
  const statusInSheetHeader =
    path === "/plan" && !sheet.desktop && sheet.snap === "full";

  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const cameraRef = useRef<MapCamera | null>(null);
  const viewReadyRef = useRef(false);
  const handleRef = useRef<ReturnType<typeof createNetworkMaplibre> | null>(null);
  const busMarkersRef = useRef<Map<string, BusEntry>>(new Map());
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const customMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pickMarkerRef = useRef<maplibregl.Marker | null>(null);
  const centerOnNextGpsRef = useRef(false);
  const stopMarkerRef = useRef<maplibregl.Marker | null>(null);
  const lineChoiceRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<number | null>(null);
  const initialViewAppliedRef = useRef(false);
  const lastFitRouteRef = useRef<string | null>(null);
  const lastBusFocusRef = useRef<string | null>(null);
  const lastFerryFocusRef = useRef<string | null>(null);
  const postLayoutRouteFitRef = useRef<string | null>(null);
  const lastHomeFitPadRef = useRef<{ top: number; bottom: number } | null>(null);
  const lastRouteFitKeyRef = useRef<string | null>(null);
  const cameraKeyRef = useRef(cameraVisitKey(0));
  const cameraPathRef = useRef(path);
  const restoringCameraRef = useRef(false);
  const holdRouteFitRef = useRef(false);
  const framedTripKeyRef = useRef<string | null>(null);
  const skipTripFitRef = useRef(false);

  const homePadNeedsNetworkRefit = useCallback(
    (pad: Required<import("maplibre-gl").PaddingOptions>): boolean => {
      if (!mapPaddingReady(pad, hostRef.current)) return false;
      const prev = lastHomeFitPadRef.current;
      if (!prev) return true;
      if (prev.bottom < 350 && pad.bottom >= 350) return true;
      if (Math.abs(pad.bottom - prev.bottom) >= 32) return true;
      if (Math.abs(pad.top - prev.top) >= 16) return true;
      return false;
    },
    [],
  );

  const applyHomeMapRefit = useCallback(
    (camera: NonNullable<typeof cameraRef.current>, pad: Required<import("maplibre-gl").PaddingOptions>) => {
      const s = sceneRef.current;
      if (homeShouldFrameHub(s)) {
        const { lat, lon } = s.userLocation!;
        camera.fitLocalArea(lat, lon, homeHubRadiusMiles(), {
          margin: 16,
          maxZoom: s.embedShowcase ? 13.25 : 14,
        });
      } else {
        const embed = s.embedShowcase;
        const desktop =
          embed ||
          (typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches);
        camera.fitNetwork({
          margin: desktop ? 6 : 18,
          maxZoom: desktop ? 13.5 : 10.85,
        });
      }
      lastHomeFitPadRef.current = { top: pad.top, bottom: pad.bottom };
    },
    [],
  );

  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const mapDataRef = useRef<NetworkMapData | null>(null);
  mapDataRef.current = mapData;
  const [linesData, setLinesData] = useState<NetworkMapLinesPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [viewReady, setViewReady] = useState(false);
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);
  /** Per-route feed for `/route/:id` so map markers appear before `/api/vehicles` warms. */
  const [routePageVehicles, setRoutePageVehicles] = useState<CompactNetworkVehicle[]>([]);
  const [planTripBusCount, setPlanTripBusCount] = useState<number | null>(null);
  /** False until the first good vehicles payload (an empty feed is a real answer, not "unknown"). */
  const [vehiclesKnown, setVehiclesKnown] = useState(false);
  const [travelGeo, setTravelGeo] = useState<GtfsGeoBundle | null>(null);
  const [ferryVehicles, setFerryVehicles] = useState<FerryVehicle[]>([]);
  const [busFailures, setBusFailures] = useState(0);
  /** Bumps when map zoom/center changes so screen-space bus offsets recompute. */
  const pendingVehicles = useRef<Promise<void> | null>(null);
  const refreshVehiclesRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    void fetchGtfsGeoBundle()
      .then(setTravelGeo)
      .catch(() => undefined);
  }, []);

  // Line filter as the map applies it: the selected route always stays visible.
  const mapLineFilter = useMemo(
    () => effectiveLineFilter(scene.lineFilter, scene.selectedRoute),
    [scene.lineFilter, scene.selectedRoute],
  );
  const favoritesActive = scene.showFavoritesOnly && !scene.lineFilter.length;
  const mapRouteAllowed = useMemo(() => lineFilterPredicate(mapLineFilter), [mapLineFilter]);

  // Favorites mode as stops see it (activity does not matter here, so it is kept apart
  // from `lineDisplay` to avoid rebuilding geometry on every activity poll).
  const favoritesFocusRoute =
    favoritesActive && favoriteSet.size > 0 ? scene.selectedRoute : null;
  const stopMuteDisplay = useMemo(
    () =>
      routeDisplayContext(null, false, favoritesActive, favoriteSet, favoritesFocusRoute),
    [favoritesActive, favoriteSet, favoritesFocusRoute],
  );

  // Same value as the map's direction button (and, on a line's page, its direction switch).
  const mapDirection = mapDirectionFilter(scene);

  // Opposite-direction lines stay visible and tappable, even when their stops are filtered.
  const lineGeometry = useMemo(() => {
    if (!linesData) return null;
    const { lines, overlapSets } = linesData;
    if (mapDirection === "all") return { lines, overlapSets };
    const wanted = filterNetworkLineFeatures(lines, mapDirection, travelGeo ?? undefined);
    const foreground = new Set(wanted.features);
    const background = lines.features.filter((f) => !foreground.has(f)).map((f) => ({
      ...f, properties: { route: f.properties?.route, dir: f.properties?.dir, opposite: true },
    }));
    // The static overlap owner can be on the opposite side of the street.
    const shared = addLineOverlaps(wanted.features as OverlapLineFeature[]);
    return {
      lines: { ...lines, features: [...background, ...shared.features] },
      overlapSets: shared.overlapSets,
    };
  }, [linesData, mapDirection, travelGeo]);

  const linesForMap = useMemo(() => {
    if (!linesData || !mapData) return null;
    const directed = withDirectionDropOffs(
      filterNetworkStopFeatures(
        linesData,
        mapData,
        mapDirection,
        travelGeo ?? undefined,
      ),
      mapData,
      travelGeo,
      mapDirection,
    );
    const boardable = filterStopFeaturesByRoutes(directed, mapRouteAllowed);
    const stops =
      scene.selectedRoute && mapDirection !== "all"
        ? withRouteDropOffs(boardable, mapData, travelGeo, scene.selectedRoute, mapDirection)
        : boardable;
    const stopsShown = favoritesModeActive(stopMuteDisplay)
      ? {
          ...stops,
          features: stops.features.map((f) => {
            const routes = (f.properties as { routes?: string[] } | null)?.routes ?? [];
            return stopMutedByFavorites(routes, stopMuteDisplay)
              ? { ...f, properties: { ...f.properties, muted: 1 } }
              : f;
          }),
        }
      : stops;
    return {
      ...linesData,
      ...lineGeometry,
      stops: stopsShown,
    };
  }, [
    linesData,
    lineGeometry,
    mapData,
    scene.selectedRoute,
    mapDirection,
    travelGeo,
    mapRouteAllowed,
    stopMuteDisplay,
  ]);

  const mapVehicles = useMemo(() => {
    let merged = vehicles;
    if (scene.selectedRoute && routePageVehicles.length > 0 && !scene.trip) {
      merged = [
        ...vehicles.filter((v) => v.route !== scene.selectedRoute),
        ...routePageVehicles,
      ];
    }
    const byDirection = filterNetworkVehicles(
      merged,
      mapDirection,
      travelGeo ?? undefined,
    );
    // Favorites mode greys buses (see busMarkerIsIdle); only the line filter hides them.
    return mapRouteAllowed
      ? byDirection.filter((v) => mapRouteAllowed(v.route))
      : byDirection;
  }, [
    vehicles,
    routePageVehicles,
    scene.selectedRoute,
    scene.trip,
    mapDirection,
    travelGeo,
    mapRouteAllowed,
  ]);

  const clusters = useMemo(
    () =>
      mapData
        ? buildNetworkStopClusters(
            mapData,
            travelGeo?.routeDirectionBoardStops ?? null,
          )
        : [],
    [mapData, travelGeo],
  );
  const clustersRef = useRef<NetworkStopCluster[]>([]);
  clustersRef.current = clusters;
  const clusterByKey = useMemo(
    () => new Map(clusters.map((c) => [c.key, c])),
    [clusters],
  );
  const clusterByKeyRef = useRef(clusterByKey);
  clusterByKeyRef.current = clusterByKey;

  // Latest values for event handlers that outlive a render.
  const pathRef = useRef(path);
  pathRef.current = path;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const vehiclesRef = useRef(vehicles);
  vehiclesRef.current = vehicles;
  const directionShapesRef = useRef<RouteDirectionShapes | undefined>(undefined);
  directionShapesRef.current = linesData?.directionShapes;

  // --- Data -----------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    void fetchNetworkMapBundle()
      .then(({ map: data, lines }) => {
        if (cancelled) return;
        setMapData(data);
        setLinesData(lines);
        sceneRef.current.setScene({
          networkRoutes: sortSimRouteShortNames(Object.keys(data.routes)),
        });
        (
          window as unknown as { __lastNetworkMapData?: typeof data }
        ).__lastNetworkMapData = data;
      })
      .catch(() => {
        if (!cancelled) setLoadError("Map lines didn’t load. Retry.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (scene.liveBoardPolling) {
      return;
    }
    let cancelled = false;
    let fastRetryId = 0;
    const mountedAt = Date.now();
    let loadedAt: number | null = null;

    const loadVehicles = (): Promise<void> => {
      if (pendingVehicles.current) return pendingVehicles.current;
      const request = fetchNetworkVehicles()
        .then((payload) => {
          if (payload.error || payload.feedStatus === "operator_failed") {
            throw new Error("Bus positions unavailable");
          }
          if (!cancelled) {
            loadedAt = Date.now();
            setVehicles(payload.vehicles);
            setVehiclesKnown(true);
            setBusFailures(0);
            sceneRef.current.setScene({
              networkVehicles: payload.vehicles,
              networkVehiclesFetchedAt: payload.fetchedAt,
            });
          }
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setBusFailures((failures) => failures + 1);
            window.clearTimeout(fastRetryId);
            fastRetryId = window.setTimeout(() => {
              if (!cancelled) void loadVehicles().catch(() => undefined);
            }, BUS_FAST_RETRY_MS);
          }
          throw error;
        })
        .finally(() => {
          pendingVehicles.current = null;
        });
      pendingVehicles.current = request;
      return request;
    };

    const refresh = () => {
      if (loadedAt !== null && Date.now() - loadedAt > BUS_MAX_AGE_MS) {
        loadedAt = null;
        setVehicles([]);
        setVehiclesKnown(false);
        sceneRef.current.setScene({ networkVehicles: null, networkVehiclesFetchedAt: null });
      }
      void loadVehicles().catch(() => undefined);
    };
    refreshVehiclesRef.current = refresh;

    void loadVehicles().catch(() => undefined);

    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - mountedAt < BUS_MOUNT_VISIBILITY_GRACE_MS) return;
      refresh();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      window.clearTimeout(fastRetryId);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [scene.liveBoardPolling]);

  useAdaptiveInterval(() => {
    if (sceneRef.current.liveBoardPolling) return;
    refreshVehiclesRef.current();
  }, NETWORK_VEHICLES_POLL_MS, [scene.liveBoardPolling]);

  useEffect(() => {
    if (scene.liveBoardPolling && scene.networkVehicles) {
      setVehicles(scene.networkVehicles);
      setVehiclesKnown(!scene.networkVehiclesFeedFailed);
      setBusFailures(0);
    }
  }, [scene.liveBoardPolling, scene.networkVehicles, scene.networkVehiclesFetchedAt, scene.networkVehiclesFeedFailed]);

  useAdaptiveInterval(() => {
    const route = scene.selectedRoute;
    if (!route || scene.trip) {
      setRoutePageVehicles([]);
      return;
    }
    void fetchRouteVehicles(route)
      .then((payload) => {
        setRoutePageVehicles(
          payload.vehicles
            .map((v) => routeVehicleToCompact(v, route, payload.lineRef))
            .filter((v): v is CompactNetworkVehicle => v !== null),
        );
      })
      .catch(() => setRoutePageVehicles([]));
  }, NETWORK_VEHICLES_POLL_MS, [scene.selectedRoute, scene.trip]);

  useEffect(() => {
    const onFocus = () => refreshVehiclesRef.current();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const refreshRouteStatusRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (scene.liveBoardPolling) return;
    let cancelled = false;
    const load = () => {
      void fetchActiveRoutes(mapDirection)
        .then((payload) => {
          if (!cancelled && Array.isArray(payload.routes)) {
            sceneRef.current.setScene({ scheduledRoutes: { ...payload, filter: mapDirection } });
          }
        })
        .catch(() => undefined);
    };
    refreshRouteStatusRef.current = load;
    load();
    return () => {
      cancelled = true;
    };
  }, [mapDirection, scene.liveBoardPolling]);

  useAdaptiveInterval(() => {
    if (sceneRef.current.liveBoardPolling) return;
    refreshRouteStatusRef.current();
  }, ROUTE_STATUS_POLL_MS, [mapDirection, scene.liveBoardPolling]);

  const schedule = scene.scheduledRoutes?.filter === mapDirection ? scene.scheduledRoutes : null;
  const routeStatus = schedule?.routes ?? null;
  useEffect(() => {
    const next = computeActiveRoutes(
      vehiclesKnown ? vehicles : null,
      routeStatus,
      mapDirection,
      travelGeo ?? undefined,
    );
    if (!sameRouteSet(next, sceneRef.current.activeRoutes)) {
      sceneRef.current.setScene({ activeRoutes: next });
    }
  }, [
    vehicles,
    vehiclesKnown,
    routeStatus,
    mapDirection,
    travelGeo,
  ]);

  // --- Picks -> navigation ---------------------------------------------------

  const pickStopByKey = useCallback((key: string): boolean => {
    if (sceneRef.current.embedShowcase) return true;
    const cluster =
      clusterByKeyRef.current.get(key) ??
      resolveStopClusterByKey(clustersRef.current, key);
    const dropOff = cluster ? undefined : stopPlaceFromMap(mapDataRef.current, key);
    if (!cluster && !dropOff) return false;
    navigateRef.current(stopPath(cluster?.stopIds ?? dropOff!.stopIds));
    return true;
  }, []);

  // Overlapping lines: a tap on a shared street lists every line there to choose from.
  const [lineChoice, setLineChoice] = useState<
    { routes: string[]; x: number; y: number } | null
  >(null);
  const [dockedLineChoice, setDockedLineChoice] = useState(() =>
    prefersDockedLineChoice(),
  );

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${640}px)`);
    const sync = () => setDockedLineChoice(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const clearOrHome = useCallback(() => {
    setLineChoice(null);
    // Tapping empty map (or a trip dot) must not drop a plan in progress.
    if (pathRef.current === "/plan") return;
    if (pathRef.current !== "/") {
      suppressNextHomeMapFocus();
      navigateRef.current("/");
      return;
    }
    const s = sceneRef.current;
    const qs = new URLSearchParams(window.location.search);
    const clearing =
      Boolean(s.selectedRoute || s.selectedBusId) || qs.has("route") || qs.has("bus");
    if (!clearing) return;
    if (qs.has("route") || qs.has("bus")) {
      qs.delete("route");
      qs.delete("bus");
      const tail = qs.toString();
      navigateRef.current(tail ? `/?${tail}` : "/", { replace: true });
    }
    s.setScene({ selectedRoute: null, selectedBusId: null, focus: null });
  }, []);

  const pickRoutes = useCallback((tapped: string[], point: { x: number; y: number }) => {
    if (sceneRef.current.embedShowcase) return;
    if (tapped.length > 1) {
      setLineChoice({ routes: tapped, ...point });
      return;
    }
    setLineChoice(null);
    const next = nextRouteForLineTap(sceneRef.current.selectedRoute, tapped);
    if (!next) suppressNextHomeMapFocus();
    navigateRef.current(next ? `/route/${encodeURIComponent(next)}` : "/");
  }, []);

  const pickBus = useCallback((v: CompactNetworkVehicle) => {
    if (sceneRef.current.embedShowcase) return;
    const id = vehicleKey(v);
    const route = encodeURIComponent(v.route);
    navigateRef.current(
      matchesVehicle(v, sceneRef.current.selectedBusId)
        ? `/route/${route}`
        : `/route/${route}?bus=${encodeURIComponent(id)}`,
    );
  }, []);

  const pickFerryTerminal = useCallback((stopId: string) => {
    if (sceneRef.current.embedShowcase) return false;
    navigateRef.current(stopPageHref(stopId));
    return true;
  }, []);

  const pickFerryVehicle = useCallback((vehicleId: string) => {
    if (sceneRef.current.embedShowcase) return false;
    navigateRef.current(`/ferry/${encodeURIComponent(vehicleId)}`);
    return true;
  }, []);

  const pickRef = useRef({
    pickStopByKey,
    clearOrHome,
    pickRoutes,
    pickBus,
    pickFerryTerminal,
    pickFerryVehicle,
  });
  pickRef.current = {
    pickStopByKey,
    clearOrHome,
    pickRoutes,
    pickBus,
    pickFerryTerminal,
    pickFerryVehicle,
  };

  // Test and tooling hooks (kept from the old network map page).
  useEffect(() => {
    const w = window as unknown as {
      __selectNetworkRoute?: (route: string | null) => void;
      __openStopCluster?: (c: NetworkStopCluster) => void;
    };
    w.__selectNetworkRoute = (route) =>
      sceneRef.current.setScene({ selectedRoute: route, selectedBusId: null });
    w.__openStopCluster = (cluster) => navigateRef.current(stopPath(cluster.stopIds));
    return () => {
      delete w.__selectNetworkRoute;
      delete w.__openStopCluster;
    };
  }, []);

  // --- Map lifecycle ---------------------------------------------------------

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !mapData || !linesData || handleRef.current) return;

    let handle: ReturnType<typeof createNetworkMaplibre>;
    try {
      handle = createNetworkMaplibre(host, {
        onStopKeyPick: (key) => pickRef.current.pickStopByKey(key),
        onFerryTerminalPick: (stopId) => pickRef.current.pickFerryTerminal(stopId),
        onFerryVehiclePick: (vehicleId) => pickRef.current.pickFerryVehicle(vehicleId),
        onRouteLinePick: (routes, point) => pickRef.current.pickRoutes(routes, point),
        onMapClick: () => pickRef.current.clearOrHome(),
        // Picking a custom location: a tap anywhere moves the pin (dragging still works).
        onPointPick: (point) => {
          const s = sceneRef.current;
          if (!s.locationPick) return false;
          s.setScene({ locationPick: point });
          return true;
        },
        onMoveEnd: () => {
          if (mapRef.current) recordMapView(host, mapRef.current);
        },
      });
    } catch (error) {
      host.dataset.mapError = error instanceof Error ? error.message : "Map could not start";
      setInitError("Map could not start. Try refreshing this page.");
      return;
    }
    const map = handle.map;
    map.on("error", (e) => {
      host.dataset.mapError = e.error?.message ?? "Map error";
      setInitError("Map hit a display error. Try refreshing this page.");
    });
    handleRef.current = handle;
    mapRef.current = map;
    cameraRef.current = createMapCamera(map, host);

    const hostWithHooks = host as HTMLDivElement & {
      __maplibreMap?: MlMap;
      __tapStopAt?: (lat: number, lon: number) => boolean;
      __readMapPadding?: () => ReturnType<typeof readMapPadding>;
    };
    hostWithHooks.__maplibreMap = map;
    hostWithHooks.__readMapPadding = () => readMapPadding(host);
    (
      hostWithHooks as HTMLDivElement & {
        __tapFerryAt?: (lat: number, lon: number) => boolean;
      }
    ).__tapFerryAt = (lat, lon) => {
      const point = map.project([lon, lat]);
      const vehicleId = ferryVehicleAt(map, point);
      if (vehicleId) return pickRef.current.pickFerryVehicle(vehicleId);
      const stopId = ferryTerminalAt(map, point);
      if (!stopId) return false;
      return pickRef.current.pickFerryTerminal(stopId);
    };
    hostWithHooks.__tapStopAt = (lat, lon) => {
      if (
        pickNetworkStopAt(map, lat, lon, (key) => {
          pickRef.current.pickStopByKey(key);
        })
      ) {
        return true;
      }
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
        pickRef.current.pickStopByKey(best.key);
        return true;
      }
      return false;
    };

    const sizeMap = () => map.resize();
    // Runs on every frame of a pinch: touch CSS only, never component state.
    const onMapViewForBuses = () => applyBusMarkerHostVars(host, map.getZoom());
    if (map.loaded()) sizeMap();
    else map.once("load", sizeMap);
    onMapViewForBuses();
    map.on("zoom", onMapViewForBuses);
    map.on("moveend", onMapViewForBuses);
    const observer = new ResizeObserver(sizeMap);
    observer.observe(host);

    handle.setGeometry(linesForMap ?? linesData);
    setMapReady(true);

    return () => {
      map.off("zoom", onMapViewForBuses);
      map.off("moveend", onMapViewForBuses);
      observer.disconnect();
    };
  }, [mapData, linesData, linesForMap]);

  useEffect(() => {
    const host = hostRef.current;
    if (!mapReady || !host || !cameraRef.current) return;
    let refitFrame = 0;
    const refitFramedCamera = () => {
      cancelAnimationFrame(refitFrame);
      refitFrame = requestAnimationFrame(() => {
        if (!viewReadyRef.current) return;
        const camera = cameraRef.current;
        const shapes = directionShapesRef.current;
        if (!camera || !shapes) return;
        const s = sceneRef.current;
        if (s.trip) return;
        const currentPath = pathRef.current;
        const homeMap = currentPath === "/" || currentPath === "/map";
        if (
          homeMap &&
          !suppressHomeNetworkRefit &&
          !s.focus &&
          !s.locationPick &&
          !s.selectedStopKey &&
          !s.selectedBusId &&
          !s.selectedFerryVehicleId &&
          readNetworkMapUrlZoom() === null
        ) {
          const pad = readMapPadding(host);
          if (!homePadNeedsNetworkRefit(pad)) return;
          applyHomeMapRefit(camera, pad);
          return;
        }
        if (s.selectedRoute && currentPath.startsWith("/route") && !s.selectedBusId) {
          const host = hostRef.current;
          if (!host || !mapPaddingReady(readMapPadding(host), host)) return;
          if (restoringCameraRef.current || holdRouteFitRef.current) return;
          const pad = readMapPadding(host);
          const routeKey = `${currentPath}:${s.selectedRoute}:${pad.bottom}`;
          if (lastRouteFitKeyRef.current === routeKey) return;
          camera.fitRoute(s.selectedRoute, shapes, { margin: 28, duration: 0 });
          lastRouteFitKeyRef.current = routeKey;
        }
      });
    };
    const sync = () => {
      if (sceneRef.current.trip) {
        cameraRef.current?.syncPadding();
        mapRef.current?.triggerRepaint();
        return;
      }
      if (sceneRef.current.locationPick) {
        cameraRef.current?.syncPadding();
        mapRef.current?.triggerRepaint();
        return;
      }
      refitFramedCamera();
    };
    sync();
    return () => {
      cancelAnimationFrame(refitFrame);
      observeMapViewport(host, sync)();
    };
  }, [mapReady, linesData, applyHomeMapRefit, homePadNeedsNetworkRefit]);

  useEffect(() => {
    viewReadyRef.current = viewReady;
  }, [viewReady]);

  /** First paint often mis-measures sheet/sidebar padding; refit once when needed, not on route dismiss. */
  useEffect(() => {
    if (!viewReady || !mapReady) return;
    const camera = cameraRef.current;
    const shapes = directionShapesRef.current;
    if (!camera || !shapes) return;
    let cancelled = false;
    const refit = () => {
      if (cancelled) return;
      const s = sceneRef.current;
      if (s.trip) return;
      if (path.startsWith("/route")) suppressHomeNetworkRefit = true;
      if (s.selectedRoute) {
        suppressHomeNetworkRefit = true;
        if (!path.startsWith("/route")) return;
        if (s.selectedBusId || restoringCameraRef.current || holdRouteFitRef.current) return;
        const host = hostRef.current;
        if (!host || !mapPaddingReady(readMapPadding(host), host)) return;
        const pad = readMapPadding(host);
        const routeKey = `${path}:${s.selectedRoute}:${pad.bottom}`;
        if (postLayoutRouteFitRef.current === routeKey) return;
        if (lastFitRouteRef.current === s.selectedRoute && lastRouteFitKeyRef.current === routeKey) {
          postLayoutRouteFitRef.current = routeKey;
          return;
        }
        camera.fitRoute(s.selectedRoute, shapes, { margin: 28, duration: cameraEaseMs() });
        postLayoutRouteFitRef.current = routeKey;
        lastFitRouteRef.current = s.selectedRoute;
        lastRouteFitKeyRef.current = routeKey;
        return;
      }
      const homeMap = path === "/" || path === "/map";
      if (
        suppressHomeNetworkRefit ||
        !homeMap ||
        readNetworkMapUrlZoom() !== null ||
        s.focus ||
        s.locationPick ||
        s.selectedStopKey ||
        s.selectedBusId ||
        s.selectedFerryVehicleId
      ) {
        return;
      }
      const hostEl = hostRef.current;
      if (!hostEl || !mapPaddingReady(readMapPadding(hostEl), hostEl)) return;
      const pad = readMapPadding(hostEl);
      if (!homePadNeedsNetworkRefit(pad)) return;
      applyHomeMapRefit(camera, pad);
    };
    refit();
    const t1 = window.setTimeout(refit, 50);
    const t2 = window.setTimeout(refit, 250);
    const t3 = window.setTimeout(refit, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [viewReady, mapReady, path, scene.selectedRoute, applyHomeMapRefit, homePadNeedsNetworkRefit]);

  useEffect(() => {
    if (!sceneRef.current.trip) return;
    cameraRef.current?.easeTo({
      paddingOnly: true,
      duration: reduceMotionPreferred() ? 0 : SHEET_FOLLOW_MS,
    });
  }, [scene.layersOpen, viewReady]);

  useEffect(() => {
    if (!mapReady || !linesForMap) return;
    handleRef.current?.setGeometry(linesForMap);
    directionShapesRef.current = linesForMap.directionShapes;
  }, [mapReady, linesForMap]);

  useEffect(() => {
    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
      mapRef.current = null;
      cameraRef.current = null;
      busMarkersRef.current.clear();
      userMarkerRef.current = null;
      customMarkerRef.current = null;
      pickMarkerRef.current = null;
      stopMarkerRef.current = null;
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    };
  }, []);

  // --- Initial camera --------------------------------------------------------

  useEffect(() => {
    const host = hostRef.current;
    const map = mapRef.current;
    if (!mapReady || !host || !map || !linesData || initialViewAppliedRef.current) return;
    let cancelled = false;

    const run = () => {
      if (cancelled || initialViewAppliedRef.current) return;
      const camera = cameraRef.current;
      if (!camera) return;
      const s = sceneRef.current;
      const stored = readUserLocation();
      const saved =
        stored && isInSimServiceArea(stored.lat, stored.lon) ? stored : null;
      const urlZoom = readNetworkMapUrlZoom();
      const stopCluster = s.selectedStopKey
        ? (clusterByKeyRef.current.get(s.selectedStopKey) ??
          resolveStopClusterByKey(clustersRef.current, s.selectedStopKey) ??
          stopPlaceFromMap(mapData, s.selectedStopKey))
        : undefined;
      const ferryTerminal = s.selectedStopKey ? ferryLandingByStopId(s.selectedStopKey) : null;
      let mode: string;
      if (s.focus) {
        camera.jumpTo({
          center: [s.focus.lon, s.focus.lat],
          zoom: s.focus.zoom ?? urlZoom ?? 13,
        });
        mode = "focus";
      } else if (
        s.selectedRoute &&
        camera.fitRoute(s.selectedRoute, linesData.directionShapes, { margin: 28 })
      ) {
        suppressHomeNetworkRefit = true;
        lastFitRouteRef.current = s.selectedRoute;
        mode = "route";
      } else if (stopCluster) {
        camera.jumpTo({
          center: [stopCluster.lon, stopCluster.lat],
          zoom: urlZoom ?? STOP_FOCUS_ZOOM,
        });
        mode = "stop";
      } else if (ferryTerminal) {
        camera.jumpTo({
          center: [ferryTerminal.lon, ferryTerminal.lat],
          zoom: urlZoom ?? STOP_FOCUS_ZOOM,
        });
        mode = "stop";
      } else if (saved) {
        camera.jumpTo({
          center: [saved.lon, saved.lat],
          zoom: urlZoom ?? 13,
        });
        mode = "saved";
      } else if (homeShouldFrameHub(s)) {
        const pad = readMapPadding(host);
        if (homePadNeedsNetworkRefit(pad)) {
          applyHomeMapRefit(camera, pad);
        }
        if (urlZoom !== null) map.setZoom(urlZoom);
        mode = "hub";
      } else {
        const pad = readMapPadding(host);
        if (homePadNeedsNetworkRefit(pad)) {
          applyHomeMapRefit(camera, pad);
        }
        if (urlZoom !== null) map.setZoom(urlZoom);
        mode = urlZoom !== null ? "url" : "fit";
      }
      initialViewAppliedRef.current = true;
      host.dataset.mapInit = mode;
      recordMapView(host, map);
      setViewReady(true);

      // First visit with geolocation granted: center when the live fix arrives (useDeviceGps).
      if (
        !saved &&
        mode === "fit" &&
        urlZoom === null &&
        navigator.permissions &&
        navigator.geolocation
      ) {
        void navigator.permissions
          .query({ name: "geolocation" })
          .then((permission) => {
            if (permission.state === "granted" && mapRef.current === map) {
              centerOnNextGpsRef.current = true;
            }
          })
          .catch(() => {
            centerOnNextGpsRef.current = true;
          });
      }
    };

    if (map.loaded()) run();
    else map.once("load", run);
    return () => {
      cancelled = true;
    };
  }, [mapReady, linesData]);

  // --- Scene -> map ----------------------------------------------------------

  const easeTarget = useCallback((center: [number, number], zoom?: number) => {
    const camera = cameraRef.current;
    if (!camera) return;
    camera.easeTo({
      center,
      zoom,
      duration: cameraEaseMs(),
    });
  }, []);

  const framePointIfNeeded = useCallback((lon: number, lat: number, minZoom?: number) => {
    const camera = cameraRef.current;
    if (!camera || restoringCameraRef.current) return;
    camera.framePoint(lon, lat, { minZoom, duration: cameraEaseMs() });
  }, []);

  // In Both, keep a one-way service from lighting up its return branch.
  const byDirection = useMemo(() => {
    if (mapDirection !== "all" || !schedule?.byDirection) return undefined;
    const sets = schedule.byDirection.map((routes) => new Set(routes));
    for (const bus of vehicles) {
      if (bus.directionId !== 1) sets[0].add(bus.route);
      if (bus.directionId !== 0) sets[1].add(bus.route);
    }
    return sets;
  }, [mapDirection, schedule, vehicles]);

  const lastDisplay = useRef<{ display: typeof lineDisplay; byDirection: typeof byDirection } | null>(null);

  // Selected route: draw it and frame it once per route.
  useEffect(() => {
    if (!mapReady) return;
    handleRef.current?.setSelectedRoute(scene.selectedRoute, {
      highlight: !scene.trip,
    });
  }, [scene.selectedRoute, scene.trip, mapReady, mapData]);

  useEffect(() => {
    if (!mapReady) return;
    const previous = lastDisplay.current;
    if (previous?.display === lineDisplay &&
        sameRouteSet(previous.byDirection?.[0] ?? null, byDirection?.[0] ?? null) &&
        sameRouteSet(previous.byDirection?.[1] ?? null, byDirection?.[1] ?? null)) return;
    lastDisplay.current = { display: lineDisplay, byDirection };
    handleRef.current?.setLineDisplay({ ...lineDisplay, byDirection });
  }, [mapReady, lineDisplay, byDirection]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.dataset.lineFilter = mapLineFilter.join(",");
  }, [mapLineFilter]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (favoritesActive && favoriteSet.size > 0) {
      host.dataset.favoritesFilter = [...favoriteSet].sort().join(",");
    } else {
      delete host.dataset.favoritesFilter;
    }
  }, [favoritesActive, favoriteSet]);

  useEffect(() => {
    const camera = cameraRef.current;
    if (!viewReady || !camera || !linesData) return;
    const route = scene.selectedRoute;
    if (!route) {
      lastFitRouteRef.current = null;
      return;
    }
    if (lastFitRouteRef.current === route) return;
    suppressHomeNetworkRefit = true;
    if (scene.trip || scene.focus || scene.selectedBusId || scene.selectedStopKey) return;
    if (restoringCameraRef.current || holdRouteFitRef.current) return;
    const host = hostRef.current;
    if (!host || !mapPaddingReady(readMapPadding(host), host)) return;
    lastFitRouteRef.current = route;
    const pad = readMapPadding(host);
    lastRouteFitKeyRef.current = `${path}:${route}:${pad.bottom}`;
    camera.fitRoute(route, linesData.directionShapes, {
      margin: 28,
      duration: cameraEaseMs(),
    });
  }, [scene.selectedRoute, scene.trip, viewReady, linesData, path]);

  // Check the first route feed once the initial geometry fit settles. Polls must
  // never undo a rider's pan or an explicit stop, trip or bus selection.
  const checkedRoute = useRef<string | null>(null);
  useEffect(() => {
    checkedRoute.current = null;
    const map = mapRef.current;
    if (!map || !viewReady) return;
    const onMove = (event: { originalEvent?: Event | null }) => {
      if (isUserInitiatedMapEvent(event)) checkedRoute.current = scene.selectedRoute;
    };
    map.on("movestart", onMove);
    return () => {
      map.off("movestart", onMove);
    };
  }, [scene.selectedRoute, viewReady]);

  useEffect(() => {
    const camera = cameraRef.current;
    const map = mapRef.current;
    const route = scene.selectedRoute;
    if (
      !viewReady ||
      !camera ||
      !map ||
      !route ||
      checkedRoute.current === route ||
      !path.startsWith("/route/") ||
      !scene.showBuses ||
      scene.trip ||
      scene.focus ||
      scene.selectedBusId ||
      scene.selectedStopKey ||
      restoringCameraRef.current ||
      holdRouteFitRef.current ||
      (!sheet.desktop && sheet.snap === "full")
    ) {
      return;
    }
    const buses = mapVehicles.filter((v) => v.route === route);
    if (!buses.length || !routePageVehicles.some((v) => v.route === route)) return;
    const check = () => {
      if (checkedRoute.current === route) return;
      if (restoringCameraRef.current || holdRouteFitRef.current) return;
      if (map.isMoving()) {
        map.once("moveend", check);
        return;
      }
      checkedRoute.current = route;
      camera.frameRouteBuses(buses);
    };
    const frame = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(frame);
      map.off("moveend", check);
    };
  }, [
    viewReady,
    path,
    scene.selectedRoute,
    scene.showBuses,
    scene.trip,
    scene.focus,
    scene.selectedBusId,
    scene.selectedStopKey,
    sheet.desktop,
    sheet.snap,
    mapVehicles,
    routePageVehicles,
  ]);

  // Save the camera for this view, and restore it when Back returns here.
  useLayoutEffect(() => {
    const camera = cameraRef.current;
    const map = mapRef.current;
    if (!viewReady || !camera || !map) return;
    const { visit, returning } = claimHistoryVisit();
    const nextKey = cameraVisitKey(visit);
    const prevKey = cameraKeyRef.current;
    const homeMap = path === "/" || path === "/map";
    const leftHome = cameraPathRef.current === "/" || cameraPathRef.current === "/map";
    if (prevKey !== nextKey) {
      const leaving = camera.readPose();
      saveCameraPose(prevKey, leaving);
      if (leftHome) saveHomeCameraPose(leaving);
      cameraKeyRef.current = nextKey;
      cameraPathRef.current = path;
      holdRouteFitRef.current = Boolean(returning && path.startsWith("/route"));
      skipTripFitRef.current = Boolean(returning && path === "/plan");
      const savedVisit = returning ? readCameraPose(nextKey) : null;
      const savedHome = !returning && homeMap ? readHomeCameraPose() : null;
      const saved = savedVisit ?? savedHome;
      if (saved) {
        if (homeMap) suppressNextHomeMapFocus();
        if (!cameraPoseClose(saved, camera.readPose())) {
          restoringCameraRef.current = true;
          camera.restorePose(saved);
          const clear = () => {
            restoringCameraRef.current = false;
            if (cameraRef.current) {
              const pose = cameraRef.current.readPose();
              saveCameraPose(cameraKeyRef.current, pose);
              if (homeMap) saveHomeCameraPose(pose);
            }
          };
          map.once("moveend", clear);
          window.setTimeout(clear, cameraEaseMs() + 80);
        } else {
          // Pose can already match while detail chrome still owns map padding.
          camera.syncPadding();
        }
      } else {
        camera.syncPadding();
      }
    } else {
      cameraPathRef.current = path;
      if (!returning) holdRouteFitRef.current = false;
    }
    if (homeMap && !restoringCameraRef.current) saveHomeCameraPose(camera.readPose());
    const persist = () => {
      if (restoringCameraRef.current) return;
      if (!cameraRef.current) return;
      const pose = cameraRef.current.readPose();
      saveCameraPose(cameraKeyRef.current, pose);
      if (pathRef.current === "/" || pathRef.current === "/map") saveHomeCameraPose(pose);
    };
    map.on("moveend", persist);
    if (!restoringCameraRef.current) persist();
    return () => {
      map.off("moveend", persist);
    };
  }, [path, search, viewReady]);

  // Selected stop: ring marker + camera.
  const selectedCluster = useMemo(() => {
    if (!scene.selectedStopKey) return undefined;
    const cluster =
      clusterByKey.get(scene.selectedStopKey) ??
      resolveStopClusterByKey(clusters, scene.selectedStopKey);
    if (cluster) return cluster;
    const dropOff = stopPlaceFromMap(mapData, scene.selectedStopKey);
    return dropOff
      ? { ...dropOff, name: "", routes: [], dropOffOnly: true }
      : undefined;
  }, [scene.selectedStopKey, clusterByKey, clusters, mapData]);

  const selectedFerry = useMemo(() => {
    if (!scene.selectedStopKey) return null;
    return ferryLandingByStopId(scene.selectedStopKey);
  }, [scene.selectedStopKey]);

  const lastStopKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!viewReady || !map) return;
    stopMarkerRef.current?.remove();
    stopMarkerRef.current = null;
    if (!selectedCluster) {
      if (selectedFerry) {
        if (lastStopKeyRef.current !== selectedFerry.stopId) {
          lastStopKeyRef.current = selectedFerry.stopId;
          if (!sceneRef.current.focus) {
            framePointIfNeeded(selectedFerry.lon, selectedFerry.lat);
          }
        }
        return;
      }
      lastStopKeyRef.current = null;
      return;
    }
    const stopEl = stopMarkerEl();
    // Ring once per pick; this effect also re-runs when the map data under the stop changes.
    if (lastStopKeyRef.current !== selectedCluster.key) stopEl.classList.add("scene-stop-marker--picked");
    stopMarkerRef.current = new maplibregl.Marker({ element: stopEl, anchor: "center" })
      .setLngLat([selectedCluster.lon, selectedCluster.lat])
      .addTo(map);
    if (lastStopKeyRef.current !== selectedCluster.key) {
      lastStopKeyRef.current = selectedCluster.key;
      if (!sceneRef.current.focus) {
        framePointIfNeeded(selectedCluster.lon, selectedCluster.lat);
      }
    }
  }, [selectedCluster, selectedFerry, viewReady, framePointIfNeeded]);

  // Explicit focus from a view.
  useEffect(() => {
    if (!viewReady || !scene.focus) return;
    const f = scene.focus;
    easeTarget([f.lon, f.lat], f.zoom);
  }, [scene.focus, viewReady, easeTarget]);

  // Selected bus: frame it once if it would sit under the sheet. Polls must not drag the camera.
  useEffect(() => {
    if (!viewReady) return;
    const id = scene.selectedBusId;
    if (!id) {
      lastBusFocusRef.current = null;
      return;
    }
    if (lastBusFocusRef.current === id) return;
    const v = mapVehicles.find((x) => matchesVehicle(x, id));
    if (!v) return;
    lastBusFocusRef.current = id;
    if (sceneRef.current.focus) return;
    framePointIfNeeded(v.lon, v.lat);
  }, [scene.selectedBusId, mapVehicles, viewReady, framePointIfNeeded]);

  // Selected NYC Ferry boat: same camera rule as a tapped bus.
  useEffect(() => {
    if (!viewReady) return;
    const id = scene.selectedFerryVehicleId;
    if (!id) {
      lastFerryFocusRef.current = null;
      return;
    }
    if (lastFerryFocusRef.current === id) return;
    const v = ferryVehicles.find((x) => matchesFerryVehicle(x, id));
    if (!v) return;
    lastFerryFocusRef.current = id;
    if (sceneRef.current.focus) return;
    framePointIfNeeded(v.lon, v.lat);
  }, [scene.selectedFerryVehicleId, ferryVehicles, viewReady, framePointIfNeeded]);

  // Custom location pick pin (draggable).
  useEffect(() => {
    const map = mapRef.current;
    const { setScene } = sceneRef.current;
    if (!mapReady || !map) return;
    pickMarkerRef.current?.remove();
    pickMarkerRef.current = null;
    const pick = scene.locationPick;
    if (!pick) return;
    const marker = new maplibregl.Marker({
      element: pickPinEl(),
      anchor: "bottom",
      draggable: true,
    })
      .setLngLat([pick.lon, pick.lat])
      .addTo(map);
    marker.on("dragend", () => {
      const ll = marker.getLngLat();
      setScene({ locationPick: { lat: ll.lat, lon: ll.lng } });
    });
    pickMarkerRef.current = marker;
    return () => {
      marker.remove();
      if (pickMarkerRef.current === marker) pickMarkerRef.current = null;
    };
  }, [scene.locationPick, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    if (!mapReady || !map || !host) return;
    const resize = () => {
      requestAnimationFrame(() => {
        // resize() cuts off a drag in progress, and letting go then counts as a tap on the
        // map. So only call it when the size really changed.
        const box = map.getContainer();
        const canvas = map.getCanvas();
        if (canvas.clientWidth !== box.clientWidth || canvas.clientHeight !== box.clientHeight) {
          map.resize();
        }
        cameraRef.current?.syncPadding();
        map.triggerRepaint();
      });
    };
    const resizeBurst = () => {
      resize();
      for (const ms of [50, 150, 350, 600]) {
        window.setTimeout(resize, ms);
      }
    };
    resizeBurst();
    // The map runs under the whole sheet, so a snap never resizes it: only glide the
    // center to the part that will still be visible.
    const followSheet = () => {
      if (sheetRef.current.desktop || sheetRef.current.snap === "full") return;
      if (restoringCameraRef.current) return;
      // First trip frame waits until the sheet leaves full; padding then glides
      // with half ↔ peek like every other page.
      if (sceneRef.current.trip && !framedTripKeyRef.current) return;
      if (map.isMoving()) {
        map.once("moveend", followSheet);
        return;
      }
      cameraRef.current?.easeTo({
        paddingOnly: true,
        duration: reduceMotionPreferred() ? 0 : SHEET_FOLLOW_MS,
      });
    };
    window.addEventListener("statentransit:sheet-snap", followSheet);
    window.addEventListener("statentransit:pick-chrome-resize", resizeBurst);
    const shell = host.closest(".shell");
    let shellRo: ResizeObserver | null = null;
    if (shell && typeof ResizeObserver !== "undefined") {
      shellRo = new ResizeObserver(resize);
      shellRo.observe(shell);
    }
    return () => {
      window.removeEventListener("statentransit:sheet-snap", followSheet);
      map.off("moveend", followSheet);
      window.removeEventListener("statentransit:pick-chrome-resize", resizeBurst);
      shellRo?.disconnect();
    };
  }, [scene.locationPick, mapReady, viewReady]);

  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    const camera = cameraRef.current;
    if (!viewReady || !map || !host || !camera || !centerOnNextGpsRef.current) return;
    const fix = scene.deviceGps;
    if (!fix || scene.userLocationIsCustom) return;
    if (scene.selectedRoute || scene.selectedStopKey) return;
    centerOnNextGpsRef.current = false;
    camera.jumpTo({ center: [fix.lon, fix.lat], zoom: 13 });
    recordMapView(host, map);
  }, [scene.deviceGps, scene.userLocationIsCustom, scene.selectedRoute, scene.selectedStopKey, viewReady]);

  // GPS accuracy circle + blue dot (hidden for custom pins and while picking).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const showGpsDot =
      !scene.locationPick && !scene.userLocationIsCustom && Boolean(scene.deviceGps ?? scene.userLocation);
    handleRef.current?.setGpsAccuracy(showGpsDot ? scene.deviceGps : null);

    if (!showGpsDot) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }

    const pos = gpsDotPosition(scene.deviceGps, scene.userLocation);
    if (!pos) return;

    if (!userMarkerRef.current) {
      userMarkerRef.current = new maplibregl.Marker({
        element: userDotEl(),
        anchor: "center",
        className: "map-marker-user-location",
      })
        .setLngLat([pos.lon, pos.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([pos.lon, pos.lat]);
    }
    const userEl = userMarkerRef.current.getElement();
    syncUserLocationMarkerStacking(userEl);
    syncUserDotHeading(userEl, pos.heading);
  }, [
    scene.deviceGps,
    scene.userLocation,
    scene.userLocationIsCustom,
    scene.locationPick,
    mapReady,
  ]);

  // Saved custom location pin (not the live GPS dot).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || scene.locationPick) return;
    customMarkerRef.current?.remove();
    customMarkerRef.current = null;
    if (!scene.userLocationIsCustom || !scene.userLocation) return;
    const loc = scene.userLocation;
    const customMarker = new maplibregl.Marker({
      element: customLocationPinEl(),
      anchor: "bottom",
      className: "map-marker-custom-location",
    })
      .setLngLat([loc.lon, loc.lat])
      .addTo(map);
    syncUserLocationMarkerStacking(customMarker.getElement());
    customMarkerRef.current = customMarker;
  }, [
    scene.userLocation,
    scene.userLocationIsCustom,
    scene.locationPick,
    mapReady,
  ]);

  // Buses.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const markers = busMarkersRef.current;
    if (!scene.showBuses) {
      for (const entry of markers.values()) entry.marker.remove();
      markers.clear();
      return;
    }
    const activeIds = new Set<string>();
    const reduceMotion = reduceMotionPreferred();
    const selectedRoute = scene.selectedRoute;
    const selectedBusId = scene.selectedBusId;
    const trip = scene.trip;
    const busFeed = trip ? (scene.tripVehicles ?? []) : mapVehicles;
    const displayCtx = lineDisplay;
    const isIdle = (route: string) => busMarkerIsIdle(route, displayCtx);
    const zOrderInput = {
      selectedBusId,
      isIdle,
      isFavoriteRoute: (route: string) => favoriteSet.has(route),
    };
    let tripBusesShown = 0;
    const glides: { entry: BusEntry; from: [number, number]; to: [number, number] }[] = [];

    const visibleBuses: CompactNetworkVehicle[] = [];
    for (const v of distinctVehicles(busFeed)) {
      if (selectedRoute !== null && v.route !== selectedRoute && !scene.lineFilter.includes(v.route)) continue;
      visibleBuses.push(v);
    }
    const feedIndex = new Map<string, number>();
    visibleBuses.forEach((v, index) => feedIndex.set(vehicleKey(v), index));
    const drawOrder = sortBusesByMarkerZIndex(visibleBuses, zOrderInput);

    for (const v of drawOrder) {
      if (trip) tripBusesShown += 1;
      const id = vehicleKey(v);
      activeIds.add(id);
      const zIndex = busMarkerZIndex(v, zOrderInput, feedIndex.get(id) ?? 0);
      const selected = matchesVehicle(v, selectedBusId);
      // Along the drawn street when the bus is on its line, else the way the bus says it faces.
      const pointerBearing =
        pointerBearingFromRouteShape(
          v.lat,
          v.lon,
          v.route,
          v.directionId,
          directionShapesRef.current,
        ) ?? compassFromMtaBearing(v.bearing);
      const entry = markers.get(id);
      if (!entry) {
        const el = busMarkerEl(v, selected, pointerBearing, displayCtx, zIndex);
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([v.lon, v.lat])
          .addTo(map);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          pickRef.current.pickBus(markers.get(id)?.vehicle ?? v);
        });
        markers.set(id, {
          marker,
          lat: v.lat,
          lon: v.lon,
          route: v.route,
          pointerBearing,
          selected,
          look: busMarkerLook(v.route, displayCtx),
          vehicle: v,
        });
        continue;
      }

      entry.vehicle = v;
      const el = entry.marker.getElement();
      const look = busMarkerLook(v.route, displayCtx);
      if (
        entry.route !== v.route ||
        entry.pointerBearing !== pointerBearing ||
        entry.selected !== selected ||
        entry.look !== look
      ) {
        renderBusMarkerOnElement(el, v, selected, pointerBearing, displayCtx, zIndex);
        if (selected && !entry.selected) pop(el.firstElementChild);
        entry.route = v.route;
        entry.pointerBearing = pointerBearing;
        entry.selected = selected;
        entry.look = look;
      } else {
        el.style.zIndex = String(zIndex);
        el.style.marginLeft = "";
        el.style.marginTop = "";
      }
      const to: [number, number] = [v.lon, v.lat];
      if (entry.lon === to[0] && entry.lat === to[1]) continue;
      if (reduceMotion) {
        entry.marker.setLngLat(to);
        entry.lat = v.lat;
        entry.lon = v.lon;
        continue;
      }
      glides.push({ entry, from: [entry.lon, entry.lat], to });
    }

    // One loop for all buses. `entry` tracks where each marker is drawn, so a run that is cut
    // short by new data continues from there.
    if (glides.length) {
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - start) / ANIM_MS));
        for (const { entry, from, to } of glides) {
          entry.lon = p === 1 ? to[0] : from[0] + (to[0] - from[0]) * p;
          entry.lat = p === 1 ? to[1] : from[1] + (to[1] - from[1]) * p;
          entry.marker.setLngLat([entry.lon, entry.lat]);
        }
        animRef.current = p < 1 ? requestAnimationFrame(step) : null;
      };
      animRef.current = requestAnimationFrame(step);
    }

    for (const [id, entry] of markers) {
      if (!activeIds.has(id)) {
        entry.marker.remove();
        markers.delete(id);
      }
    }

    setPlanTripBusCount(trip && scene.showBuses ? tripBusesShown : null);

    return () => {
      if (animRef.current != null) cancelAnimationFrame(animRef.current);
    };
  }, [
    mapVehicles,
    scene.tripVehicles,
    scene.selectedRoute,
    scene.selectedBusId,
    scene.showBuses,
    scene.trip,
    scene.activeRoutes,
    scene.showAllRouteColors,
    scene.showFavoritesOnly,
    favoriteSet,
    mapReady,
    lineDisplay,
  ]);

  // Planned trip (walk, ride, stops, live bus) from scene.trip; see trip-overlay.ts.
  const tripRef = useRef<TripOverlay | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    if (!mapReady || !map || !host) return;
    const trip = attachTripOverlay(map);
    tripRef.current = trip;
    const initial = sceneRef.current.trip;
    trip.setTrip(
      initial
        ? overlayTripFromScene(initial, directionShapesRef.current, travelGeo)
        : null,
    );
    return () => {
      trip.destroy();
      tripRef.current = null;
    };
  }, [mapReady]);
  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    if (!mapReady || !map || !host) return;
    let applying = false;
    const apply = () => {
      if (applying) return;
      applying = true;
      try {
        const visible = siferryEnabled() && ferryAgencyOnMap(scene, "nyc-dot-siferry");
        const ready = syncSiferryLayers(map, { visible, geo: travelGeo });
        host.dataset.ferryLayer = visible && ready && siferryLayersReady(map) ? "on" : "off";
        const nycVisible = nycferryEnabled() && ferryAgencyOnMap(scene, "nyc-ferry");
        const nycReady = syncNycferryLayers(map, { visible: nycVisible, geo: travelGeo });
        host.dataset.nycFerryLayer =
          nycVisible && nycReady && nycferryLayersReady(map) ? "on" : "off";
        // Skip unchanged GeoJSON. setData on every idle retriggers styledata and
        // stalls sheet drags.
        if (nycVisible) setNycferryVehicles(map, ferryVehicles);
        else setNycferryVehicles(map, []);
      } finally {
        applying = false;
      }
    };
    apply();
    map.on("styledata", apply);
    map.on("idle", apply);
    map.on("load", apply);
    return () => {
      map.off("styledata", apply);
      map.off("idle", apply);
      map.off("load", apply);
    };
  }, [
    mapReady,
    travelGeo,
    scene.showFerry,
    scene.showNycFerry,
    scene.embedShowcase,
    scene.selectedStopKey,
    scene.selectedFerryVehicleId,
    ferryVehicles,
  ]);

  const nycFerryOnMap = nycferryEnabled() && ferryAgencyOnMap(scene, "nyc-ferry");

  useEffect(() => {
    if (!nycFerryOnMap) {
      setFerryVehicles([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      void fetchNycferryVehicles()
        .then((payload) => {
          if (!cancelled) setFerryVehicles(payload.vehicles);
        })
        .catch(() => {
          if (!cancelled) setFerryVehicles([]);
        });
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [nycFerryOnMap]);

  useAdaptiveInterval(() => {
    if (!nycferryEnabled() || !ferryAgencyOnMap(sceneRef.current, "nyc-ferry")) {
      return;
    }
    void fetchNycferryVehicles()
      .then((payload) => setFerryVehicles(payload.vehicles))
      .catch(() => undefined);
  }, NETWORK_VEHICLES_POLL_MS, [nycFerryOnMap]);

  // Ferry boats, placed from the schedule (there is no SI Ferry position feed).
  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    // Waiting for the route geometry keeps this to one schedule fetch per visit.
    if (!mapReady || !map || !host || !travelGeo) return;
    if (!siferryEnabled() || !ferryAgencyOnMap(scene, "nyc-dot-siferry")) return;
    return attachFerryBoats(map, host, siferryLine(travelGeo));
  }, [
    mapReady,
    travelGeo,
    scene.showFerry,
    scene.embedShowcase,
    scene.selectedStopKey,
  ]);

  useEffect(() => {
    if (!mapReady) return;
    syncNearbyRadius(handleRef.current, path, scene);
  }, [
    mapReady,
    path,
    scene.userLocation,
    scene.userLocationIsCustom,
    scene.deviceGps,
    scene.locationPick,
    scene.trip,
    scene.arrivalsNearMiles,
  ]);
  useEffect(() => {
    const overlay = tripRef.current;
    if (!overlay) return;
    const trip = scene.trip;
    if (!trip) {
      overlay.setTrip(null);
      return;
    }
    overlay.setTrip(overlayTripFromScene(trip, directionShapesRef.current, travelGeo));
  }, [scene.trip, mapReady, linesData, travelGeo]);

  // One camera move per start, end and trip. Refresh, late lines, pans and sheet
  // snaps redraw or glide padding; they do not reframe.
  useEffect(() => {
    const camera = cameraRef.current;
    if (!mapReady || !viewReady || !camera) return;
    const trip = scene.trip;
    if (!trip) {
      framedTripKeyRef.current = null;
      // Empty planner (or another page) is a new trip later, not a Back restore.
      if (path !== "/plan" || sheet.snap === "full") skipTripFitRef.current = false;
      return;
    }
    const key = tripFrameKey(trip);
    if (skipTripFitRef.current || restoringCameraRef.current) {
      framedTripKeyRef.current = key;
      skipTripFitRef.current = false;
      return;
    }
    if (framedTripKeyRef.current === key) return;
    if (!sheet.desktop && sheet.snap === "full") return;
    const overlayTrip = overlayTripFromScene(trip, directionShapesRef.current, travelGeo);
    const bounds = tripOverlayBounds(overlayTrip);
    if (!bounds) return;
    framedTripKeyRef.current = key;
    camera.fitTrip(bounds, { duration: cameraEaseMs() });
  }, [
    scene.trip,
    mapReady,
    viewReady,
    linesData,
    travelGeo,
    sheet.desktop,
    sheet.snap,
    path,
  ]);

  // The chooser belongs to one tap: drop it when the view changes or on Escape.
  useEffect(() => setLineChoice(null), [path]);

  useEffect(() => {
    if (!lineChoice) return;
    const onPointerDown = (e: PointerEvent) => {
      const popup = lineChoiceRef.current;
      if (!popup) return;
      const target = e.target;
      if (target instanceof Node && popup.contains(target)) return;
      setLineChoice(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [lineChoice]);

  useEffect(() => {
    if (!lineChoice || !mapReady) return;
    const map = mapRef.current;
    if (!map) return;
    const dismissOnUserGesture = (event: { originalEvent?: Event | null }) => {
      if (!isUserInitiatedMapEvent(event)) return;
      setLineChoice(null);
    };
    map.on("movestart", dismissOnUserGesture);
    map.on("dragstart", dismissOnUserGesture);
    map.on("zoomstart", dismissOnUserGesture);
    map.on("rotatestart", dismissOnUserGesture);
    return () => {
      map.off("movestart", dismissOnUserGesture);
      map.off("dragstart", dismissOnUserGesture);
      map.off("zoomstart", dismissOnUserGesture);
      map.off("rotatestart", dismissOnUserGesture);
    };
  }, [lineChoice, mapReady]);

  const overlay = loadError ?? initError;

  const linePicker = useLingering(lineChoice);
  const shownLineChoice = linePicker.shown;
  const lineChoiceAnchorStyle = useMemo(() => {
    if (!shownLineChoice || dockedLineChoice) return undefined;
    const host = hostRef.current;
    if (!host) {
      return { left: shownLineChoice.x, top: shownLineChoice.y };
    }
    const sheetH =
      parseFloat(
        getComputedStyle(host.closest(".shell") ?? document.documentElement).getPropertyValue(
          "--sheet-h",
        ),
      ) || 0;
    const pos = anchoredLineChoicePosition(
      shownLineChoice.x,
      shownLineChoice.y,
      host.clientWidth,
      host.clientHeight,
      sheetH,
    );
    return { left: pos.left, top: pos.top };
  }, [shownLineChoice, dockedLineChoice, sheet.snap, sheet.height]);

  const statusMessage = overlay
    ? { text: overlay, role: "alert" as const, extraClass: "" }
    : !mapReady
      ? { text: "Loading map…", role: undefined, extraClass: "" }
      : (busFailures >= 2 ||
          (scene.liveBoardPolling && scene.networkVehiclesFeedFailed)) &&
          !scene.trip
        ? {
            text: "Buses aren't on the map yet.",
            role: "status" as const,
            extraClass: "",
          }
        : scene.trip &&
            scene.showBuses &&
            scene.tripVehicles != null &&
            planTripBusCount === 0
          ? {
              text: "No buses on the way yet",
              role: "status" as const,
              extraClass: " map-trip-bus-empty",
            }
          : null;

  const renderMapStatus = (inBar: boolean): ComponentChildren => {
    if (!statusMessage) return null;
    return (
      <p
        class={`map-chrome-chip shell-map__status${inBar ? " shell-map__status--in-sheet" : ""}${statusMessage.extraClass}`}
        role={statusMessage.role}
      >
        {statusMessage.text}
      </p>
    );
  };

  return (
    <div class="shell-map">
      <div
        class="map-page__map network-map-host"
        ref={hostRef}
        role="application"
        aria-label="SIM express network map"
        tabIndex={-1}
      />
      {shownLineChoice ? (
        <LinePicker
          pickerRef={lineChoiceRef}
          title="Which line?"
          label="Lines on this street"
          mode="single"
          routes={shownLineChoice.routes}
          closing={linePicker.closing}
          display={lineDisplay}
          isSelected={(route) => scene.selectedRoute === route}
          onChip={(route) => {
            pickRoutes([route], shownLineChoice);
          }}
          onClose={() => setLineChoice(null)}
          closeLabel="Close line picker"
          placement={
            lineChoiceAnchorStyle
              ? { kind: "anchored", ...lineChoiceAnchorStyle }
              : { kind: "dock" }
          }
        />
      ) : null}
      {scene.embedShowcase
        ? null
        : statusMessage && statusInSheetHeader && sheetHeaderHost
          ? createPortal(renderMapStatus(true), sheetHeaderHost)
          : renderMapStatus(false)}
    </div>
  );
}
