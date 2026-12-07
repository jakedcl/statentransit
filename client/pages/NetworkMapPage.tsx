import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "preact/compat";
import { NETWORK_VEHICLES_POLL_MS } from "@config/network-map";
import { fetchNetworkMapBundle, fetchNetworkVehicles } from "../lib/api";
import type {
  CompactNetworkVehicle,
  NetworkMapData,
  NetworkMapLinesPayload,
} from "../lib/types";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { Sheet } from "../components/ui/Sheet";
import { IconButton } from "../components/ui/IconButton";
import { IconLocate } from "../components/ui/Icons";
import { MapLegend } from "../components/map/MapLegend";
import { MapCard, type MapSelection } from "../components/map/MapCard";
import type { NetworkMapHandle } from "../components/NetworkMap";
import {
  buildNetworkStopClusters,
  type NetworkStopCluster,
} from "../lib/network-map-stop-clusters";
import { readUserLocation } from "../lib/user-location";
import { nextRouteForLineTap } from "../lib/network-map-selection";
import { readNetworkMapUrlZoom } from "../lib/leaflet-basemap";

(
  window as unknown as {
    __buildNetworkStopClusters?: typeof buildNetworkStopClusters;
  }
).__buildNetworkStopClusters = buildNetworkStopClusters;

const NetworkMap = lazy(() => import("../components/NetworkMap"));

const ROUTE_PARAM = "route";

function readUrlRoute(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(ROUTE_PARAM) || null;
}

function writeUrlRoute(route: string | null) {
  const url = new URL(window.location.href);
  if (route) url.searchParams.set(ROUTE_PARAM, route);
  else url.searchParams.delete(ROUTE_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

function desktopDefaultLegendOpen(routeCount: number): boolean {
  if (typeof window === "undefined") return false;
  if (!window.matchMedia("(min-width: 1024px)").matches) return false;
  return routeCount <= 12;
}

export function NetworkMapPage() {
  const [initialView, setInitialView] = useState<{
    saved: ReturnType<typeof readUserLocation>;
    urlZoom: ReturnType<typeof readNetworkMapUrlZoom>;
  } | null>(null);
  useEffect(() => {
    setInitialView({
      saved: readUserLocation(),
      urlZoom: readNetworkMapUrlZoom(),
    });
  }, []);
  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [linesData, setLinesData] = useState<NetworkMapLinesPayload | null>(
    null,
  );
  const [mapError, setMapError] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);
  const [busFailures, setBusFailures] = useState(0);
  const [clock, setClock] = useState(Date.now);
  const pendingVehicles = useRef<Promise<void> | null>(null);
  const [selectedRoute, setSelectedRouteState] = useState<string | null>(null);
  const routesHydrated = useRef(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const mapRef = useRef<NetworkMapHandle>(null);
  const stopOpener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void fetchNetworkMapBundle()
      .then(({ map: data, lines }) => {
        setMapData(data);
        setLinesData(lines);
        (
          window as unknown as {
            __lastNetworkMapData?: typeof data;
            __openStopCluster?: (c: NetworkStopCluster) => void;
          }
        ).__lastNetworkMapData = data;
        (
          window as unknown as {
            __openStopCluster?: (c: NetworkStopCluster) => void;
          }
        ).__openStopCluster = (cluster) =>
          setSelection({
            kind: "stop",
            key: cluster.key,
            name: cluster.name,
            stopIds: cluster.stopIds,
          });
      })
      .catch(() => setMapError("Couldn’t load route shapes. Try again in a moment."));
  }, []);

  const { lastUpdated, refresh } = useVisiblePolling(() => {
    if (pendingVehicles.current) return pendingVehicles.current;
    const request = fetchNetworkVehicles()
      .then((payload) => {
        if (payload.error || payload.feedStatus === "operator_failed") {
          throw new Error("Bus positions unavailable");
        }
        setVehicles(payload.vehicles);
        setBusFailures(0);
        setClock(Date.now());
      })
      .catch((error: unknown) => {
        setBusFailures((failures) => failures + 1);
        throw error;
      })
      .finally(() => { pendingVehicles.current = null; });
    pendingVehicles.current = request;
    return request;
  }, NETWORK_VEHICLES_POLL_MS);

  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const routes = useMemo(() => {
    if (mapData) return Object.keys(mapData.routes).sort();
    return [];
  }, [mapData]);

  useEffect(() => {
    if (!routes.length || routesHydrated.current) return;
    routesHydrated.current = true;
    const fromUrl = readUrlRoute();
    if (fromUrl && routes.includes(fromUrl)) setSelectedRouteState(fromUrl);
    setLegendOpen(desktopDefaultLegendOpen(routes.length));
  }, [routes]);

  const setSelectedRoute = useCallback((route: string | null) => {
    setSelectedRouteState(route);
    writeUrlRoute(route);
  }, []);

  const toggleRoute = useCallback(
    (route: string) => setSelectedRoute(selectedRoute === route ? null : route),
    [selectedRoute, setSelectedRoute],
  );

  useEffect(() => {
    (
      window as unknown as {
        __selectNetworkRoute?: (route: string | null) => void;
      }
    ).__selectNetworkRoute = setSelectedRoute;
    return () => {
      delete (window as unknown as { __selectNetworkRoute?: unknown })
        .__selectNetworkRoute;
    };
  }, [setSelectedRoute]);

  const linesSummary = selectedRoute
    ? `${selectedRoute} highlighted`
    : routes.length
      ? `${routes.length} routes`
      : undefined;

  const selectedBusId = useMemo(() => {
    if (!selection || selection.kind !== "bus") return null;
    const v = selection.vehicle;
    return v.id ?? `${v.route}:${v.lat}:${v.lon}`;
  }, [selection]);

  const dismissSelection = useCallback(() => {
    stopOpener.current = null;
    setSelection(null);
  }, []);

  const clearMap = useCallback(() => {
    dismissSelection();
    setSelectedRoute(null);
  }, [dismissSelection, setSelectedRoute]);

  const closeSelection = useCallback(() => {
    const opener = stopOpener.current;
    dismissSelection();
    opener?.focus({ preventScroll: true });
  }, [dismissSelection]);

  useEffect(() => {
    if (!selection && !selectedRoute) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (selection) closeSelection();
      else setSelectedRoute(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection, selectedRoute, closeSelection, setSelectedRoute]);

  const feedSummary = busFailures >= 2
    ? "Couldn’t load buses."
    : lastUpdated === null
      ? undefined
      : `Updated ${Math.max(0, Math.floor((clock - lastUpdated) / 1000))}s ago`;

  const sheetSummary = [linesSummary, feedSummary].filter(Boolean).join(" · ");

  const requestLocate = () => {
    if (!navigator.geolocation) {
      setLocateMessage("Location isn’t available in this browser.");
      return;
    }
    setLocateMessage("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        mapRef.current?.setUserLocation(latitude, longitude);
        mapRef.current?.panTo(latitude, longitude);
        setLocateMessage(null);
      },
      () => {
        setLocateMessage("Turn on location to center the map.");
        mapRef.current?.clearUserLocation();
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  return (
    <section class="map-page" aria-label="SIM network map">
      {mapError ? (
        <p class="state-friendly map-page__error">{mapError}</p>
      ) : mapData && linesData ? (
        <Suspense fallback={<p class="state-friendly map-page__error">Loading map…</p>}>
          <NetworkMap
            ref={mapRef}
            data={mapData}
            lines={linesData}
            initialViewReady={initialView !== null}
            initialSavedLocation={initialView?.saved ?? null}
            initialUrlZoom={initialView?.urlZoom ?? null}
            vehicles={vehicles}
            selectedRoute={selectedRoute}
            selectedBusId={selectedBusId}
            onStopPick={(stop, opener) => {
              stopOpener.current = opener;
              setSelection({
                kind: "stop",
                key: stop.key,
                name: stop.name,
                stopIds: stop.stopIds,
              });
            }}
            onBusPick={(vehicle) => {
              stopOpener.current = null;
              const id = vehicle.id ?? `${vehicle.route}:${vehicle.lat}:${vehicle.lon}`;
              if (id === selectedBusId) {
                clearMap();
                return;
              }
              setSelection({ kind: "bus", vehicle });
              setSelectedRoute(vehicle.route);
            }}
            onRoutePick={(tapped) => {
              dismissSelection();
              setSelectedRoute(nextRouteForLineTap(selectedRoute, tapped));
            }}
            onMapPress={clearMap}
          />
        </Suspense>
      ) : (
        <p class="state-friendly map-page__error">Loading route shapes…</p>
      )}

      <div class="map-page__locate">
        <IconButton label="Center map on your location" onClick={requestLocate}>
          <IconLocate />
        </IconButton>
      </div>

      {locateMessage ? (
        <p class="map-page__banner" role="status">
          {locateMessage}
        </p>
      ) : null}

      <div class="map-page__panels">
        {!mapError && routes.length > 0 ? (
          <Sheet
            title="SIM routes"
            summary={sheetSummary || undefined}
            expanded={legendOpen}
            onToggle={() => setLegendOpen((open) => !open)}
            class="map-sheet"
          >
            <MapLegend
              routes={routes}
              selected={selectedRoute}
              onSelect={toggleRoute}
              onClear={() => setSelectedRoute(null)}
            />
          </Sheet>
        ) : null}

        {selection ? (
          <MapCard
            selection={selection}
            selectedRoute={selectedRoute}
            onRouteSelect={toggleRoute}
            onClose={closeSelection}
          />
        ) : null}
      </div>

    </section>
  );
}
