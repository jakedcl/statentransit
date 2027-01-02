import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { CommuteDirection } from "@config/favorites";
import { ARRIVALS_NEAR_MILES } from "@config/arrivals";
import { lineFilterPredicate } from "@config/line-filter";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import {
  findNearbyForTravelFilter,
  findNearestStopsForTravelFilter,
} from "@config/nearby-sim-stops";
import {
  fetchGtfsGeoBundle,
  fetchHealth,
  fetchLiveBoard,
  fetchStopsMonitoring,
  fetchActiveRoutes,
  fetchNetworkVehicles,
  loadedGtfsGeoBundle,
  loadedHealth,
  type LiveBoardPayload,
} from "../lib/api";
import { prepareNearbyArrivalsDisplay } from "../lib/nearby-feed-display";
import type { GtfsGeoBundle, NearbySimStop, StopMonitoringPayload } from "../lib/types";
import { applyDeviceGpsFix, deviceGpsFromCoords } from "../lib/device-gps";
import { DOWNTOWN_HUB } from "../lib/downtown-hub";
import { applyOutOfAreaGpsFallback } from "../lib/service-area-fallback";
import { isInSimServiceArea } from "@config/sim-service-area";
import { locateDevice } from "../lib/device-position";
import { useScene } from "../shell/scene";
import {
  readUserLocation,
  saveNearMeWalkContext,
} from "../lib/user-location";
import { mergeMonitoringBatch } from "../lib/monitoring-merge";
import { nearbyLocationMovedEnough } from "../lib/nearby-location-move";
import { useOnlineStatus } from "./useOnlineStatus";
import { useVisiblePolling } from "./useVisiblePolling";

const NEARBY_POLL_MS = 30_000;
/** By now a bus feed that was still loading has usually landed in the Worker's cache. */
const PENDING_BUSES_RETRY_MS = 12_000;

type NearbySnapshot = {
  /** Place and filters the list was built for. */
  key: string;
  at: number;
  commute: CommuteDirection | null;
  stops: NearbySimStop[];
  beyondRange: boolean;
  monitoring: Partial<Record<string, StopMonitoringPayload | null>>;
  lastFetchedAt: string | null;
};

/** The last list, kept while another page is open so coming back is instant. */
let lastNearby: NearbySnapshot | null = null;
const NEARBY_SNAPSHOT_MS = 60_000;

function nearbyKey(
  coords: { lat: number; lon: number } | null,
  direction: TravelDirectionFilter,
  lineFilterKey: string,
): string {
  return coords ? [coords.lat, coords.lon, direction, lineFilterKey].join("|") : "";
}

export type ArrivalsGeoPhase =
  | "locating"
  | "ready"
  | "denied"
  /** Permission is fine but no fix arrived (no signal, slow GPS): retryable, not "off". */
  | "failed"
  | "unavailable";

export function useArrivalsFeed(at?: Date) {
  const {
    travelDirectionFilter: pickedDirectionFilter,
    pageDirection,
    lineFilter,
    userLocation,
    userLocationIsCustom,
    userLocationAtHub,
    gpsOutsideServiceArea,
    embedShowcase,
    setScene,
  } = useScene();
  // The Downtown hub is for catching a bus home: Staten Island-bound, whatever filter was picked before.
  const travelDirectionFilter: TravelDirectionFilter = userLocationAtHub
    ? (pageDirection ?? "to_staten_island")
    : pickedDirectionFilter;
  const lineFilterKey = lineFilter.join(",");
  const routeAllowed = useMemo(() => lineFilterPredicate(lineFilter), [lineFilterKey]);
  const customLocationRef = useRef(userLocationIsCustom);
  customLocationRef.current = userLocationIsCustom;
  const [fixtureMode, setFixtureMode] = useState(() => loadedHealth()?.fixtureMode ?? false);
  const [scheduleReliable, setScheduleReliable] = useState(
    () => loadedHealth()?.scheduleReliable !== false,
  );
  const [geo, setGeo] = useState<GtfsGeoBundle | null>(loadedGtfsGeoBundle);
  const hubCoords =
    embedShowcase && userLocation
      ? { lat: userLocation.lat, lon: userLocation.lon }
      : null;
  const initial = readUserLocation();
  const initialCoords =
    hubCoords ??
    (initial && isInSimServiceArea(initial.lat, initial.lon)
      ? { lat: initial.lat, lon: initial.lon }
      : null);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(initialCoords);
  const coordsRef = useRef(coords);
  coordsRef.current = coords;
  const [geoPhase, setGeoPhase] = useState<ArrivalsGeoPhase>(coords ? "ready" : "locating");
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [snapshot] = useState(() =>
    !at && lastNearby &&
    Date.now() - lastNearby.at < NEARBY_SNAPSHOT_MS &&
    lastNearby.key === nearbyKey(coords, travelDirectionFilter, lineFilterKey)
      ? lastNearby
      : null,
  );
  const [commute, setCommute] = useState<CommuteDirection | null>(snapshot?.commute ?? null);
  const [stops, setStops] = useState<NearbySimStop[]>(snapshot?.stops ?? []);
  const [monitoring, setMonitoring] = useState<Partial<Record<string, StopMonitoringPayload | null>>>(
    snapshot?.monitoring ?? {},
  );
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [beyondRange, setBeyondRange] = useState(snapshot?.beyondRange ?? false);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(snapshot?.lastFetchedAt ?? null);
  const lastFetchedAtRef = useRef(lastFetchedAt);
  lastFetchedAtRef.current = lastFetchedAt;
  const refreshRequestedRef = useRef(false);
  const latestNearbyRequest = useRef(0);
  const pendingBusesTimer = useRef(0);
  useEffect(() => () => {
    latestNearbyRequest.current++;
    window.clearTimeout(pendingBusesTimer.current);
  }, []);
  const [nearestMode, setNearestMode] = useState(false);
  const offline = useOnlineStatus();
  const offlineRef = useRef(offline);
  offlineRef.current = offline;

  useEffect(() => {
    void fetchHealth()
      .then((h) => {
        setFixtureMode(h.fixtureMode);
        setScheduleReliable(h.scheduleReliable !== false);
      })
      .catch(() => undefined);
    void fetchGtfsGeoBundle()
      .then(setGeo)
      .catch(() => undefined);
  }, []);

  const applyNearbyCoords = (
    next: { lat: number; lon: number },
    force = false,
  ) => {
    if (
      !force &&
      !customLocationRef.current &&
      !nearbyLocationMovedEnough(coordsRef.current, next)
    ) {
      setGeoPhase("ready");
      setGeoMessage(null);
      return;
    }
    coordsRef.current = next;
    setCoords(next);
    setGeoPhase("ready");
    setGeoMessage(null);
  };

  useEffect(() => {
    if (!userLocation) return;
    applyNearbyCoords(
      { lat: userLocation.lat, lon: userLocation.lon },
      userLocationIsCustom,
    );
  }, [userLocation?.lat, userLocation?.lon, userLocationIsCustom]);

  // Ask the device where it is: on first load with no saved spot, and from the "use my location" button.
  const refreshRef = useRef<() => void>(() => undefined);
  const stopLocateRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopLocateRef.current?.(), []);

  const locate = useCallback(
    (opts: { fresh: boolean }) => {
      stopLocateRef.current?.();
      let applied = false;
      stopLocateRef.current = locateDevice(
        {
          onFix: (coords) => {
            const fix = deviceGpsFromCoords(coords);
            if (fix) {
              applyDeviceGpsFix(setScene, fix, {
                updateUserLocation: opts.fresh || !customLocationRef.current,
              });
              applyNearbyCoords({ lat: fix.lat, lon: fix.lon }, opts.fresh);
            } else {
              const shouldFallback = opts.fresh || !customLocationRef.current;
              if (shouldFallback) {
                applyOutOfAreaGpsFallback(setScene);
                applyNearbyCoords(
                  { lat: DOWNTOWN_HUB.lat, lon: DOWNTOWN_HUB.lon },
                  true,
                );
              }
            }
            // Pressing the button at the same spot still reloads; a later precise fix just moves coords.
            if (opts.fresh && !applied) refreshRef.current();
            applied = true;
          },
          onFail: (failure) => {
            if (failure === "denied") {
              setGeoPhase("denied");
              setGeoMessage(
                opts.fresh
                  ? "Your browser is blocking location for this site. Allow it in your browser’s settings, then try again."
                  : "See live times at the stops around you.",
              );
            } else if (failure === "unsupported") {
              setGeoPhase("unavailable");
              setGeoMessage("This browser can’t share location.");
            } else {
              setGeoPhase("failed");
              setGeoMessage("We couldn’t find you. Check your signal and try again.");
            }
          },
        },
        { quickMaxAgeMs: opts.fresh ? 10_000 : undefined },
      );
    },
    [setScene],
  );

  useEffect(() => {
    if (embedShowcase || coords) return;
    locate({ fresh: false });
  }, [coords, locate, embedShowcase]);

  useEffect(() => {
    if (at) {
      setScene({ liveBoardPolling: true, networkVehicles: [], networkVehiclesFeedFailed: false,
        scheduledRoutes: null });
    } else {
      // Coords are enough: the map can wait for the nearby board instead of racing it.
      setScene({ liveBoardPolling: Boolean(coords) });
    }
    return () => setScene({ liveBoardPolling: false });
  }, [coords, geo, setScene, at]);

  const loadNearby = useCallback(async () => {
    if (!coords || !geo) return;
    const request = ++latestNearbyRequest.current;
    window.clearTimeout(pendingBusesTimer.current);
    try {
      const bundle = geo;
      const payload = nearestMode
        ? findNearestStopsForTravelFilter(
            bundle,
            coords.lat,
            coords.lon,
            travelDirectionFilter,
            undefined,
            routeAllowed,
          )
        : findNearbyForTravelFilter(
            bundle,
            coords.lat,
            coords.lon,
            travelDirectionFilter,
            undefined,
            undefined,
            routeAllowed,
          );
      if (request !== latestNearbyRequest.current) return;
      setCommute(payload.commute);
      setStops(payload.stops);
      setBeyondRange(Boolean(payload.beyondRange));
      if (payload.stops.length) {
        saveNearMeWalkContext(
          payload.stops.map((s) => ({
            stopId: s.stopId,
            stopName: s.name,
            walkMinutes: s.walkMinutes,
            distanceMeters: s.distanceMeters,
            routeShortName: "",
          })),
        );
      }

      if (offlineRef.current) return;

      const ids = payload.stops.map((stop) => stop.stopId);
      const showRefresh = refreshRequestedRef.current || lastFetchedAtRef.current == null;
      refreshRequestedRef.current = false;
      if (showRefresh) setMonitoringLoading(ids.length > 0);
      // Without nearby stops there is no board request to supply map service or buses.
      setScene({ liveBoardPolling: !!at || ids.length > 0 });
      if (ids.length === 0) {
        setMonitoring({});
        if (at) {
          const active = await fetchActiveRoutes(travelDirectionFilter, at);
          if (request === latestNearbyRequest.current) {
            setScene({ scheduledRoutes: { ...active, filter: travelDirectionFilter } });
          }
        }
        return;
      }
      if (at) {
        const [rows, active] = await Promise.all([
          fetchStopsMonitoring(ids, at),
          fetchActiveRoutes(travelDirectionFilter, at),
        ]);
        if (request !== latestNearbyRequest.current) return;
        setScene({ scheduledRoutes: { ...active, filter: travelDirectionFilter } });
        setMonitoring(rows);
        setLastFetchedAt(at.toISOString());
        return;
      }
      const board = await fetchLiveBoard(ids, travelDirectionFilter, {
        includeActiveRoutes: true,
      });
      if (request !== latestNearbyRequest.current) return;
      setLastFetchedAt(board.asOf);
      const showBuses = (vehicles: LiveBoardPayload["vehicles"], fetchedAt: string, failed: boolean) =>
        setScene({
          networkVehicles: failed ? [] : vehicles,
          networkVehiclesFetchedAt: fetchedAt,
          networkVehiclesFeedFailed: failed,
        });
      setScene({ scheduledRoutes: board.activeRoutes ? {
        filter: travelDirectionFilter, routes: board.activeRoutes, byDirection: board.byDirection,
      } : null });
      if (board.feedStatus === "pending") {
        // Keep any buses already on the map, and ask again before the next full poll.
        pendingBusesTimer.current = window.setTimeout(() => {
          void fetchNetworkVehicles()
            .then((feed) => {
              if (request !== latestNearbyRequest.current) return;
              showBuses(feed.vehicles, feed.fetchedAt, feed.feedStatus === "operator_failed");
            })
            .catch(() => undefined);
        }, PENDING_BUSES_RETRY_MS);
      } else {
        showBuses(board.vehicles, board.vehiclesFetchedAt, board.feedStatus === "operator_failed");
      }
      setMonitoring((previous) =>
        mergeMonitoringBatch(previous, board.monitoring, {
          retainExistingOnNull: offlineRef.current,
        }),
      );
    } catch (error) {
      if (request === latestNearbyRequest.current) {
        setStops((previous) => (previous.length > 0 ? previous : []));
        setMonitoring((previous) => {
          const hadData = Object.values(previous).some((row) => row != null);
          return hadData ? previous : {};
        });
      }
      throw error;
    } finally {
      if (request === latestNearbyRequest.current) setMonitoringLoading(false);
    }
  }, [at, coords, nearestMode, geo, travelDirectionFilter, routeAllowed, setScene]);

  const {
    loading: nearbyLoading,
    error: nearbyError,
    refresh,
  } = useVisiblePolling(loadNearby, at ? 0 : NEARBY_POLL_MS, [
    coords?.lat,
    coords?.lon,
    nearestMode,
    geo,
    travelDirectionFilter,
    lineFilterKey,
  ]);

  refreshRef.current = () => {
    refreshRequestedRef.current = true;
    refresh();
  };
  const refreshArrivals = refreshRef.current;

  useEffect(() => {
    setNearestMode(false);
  }, [coords?.lat, coords?.lon]);

  useEffect(() => {
    setScene({
      arrivalsNearMiles: nearestMode ? null : ARRIVALS_NEAR_MILES,
    });
  }, [nearestMode, setScene]);

  const wasOffline = useRef(offline);
  useEffect(() => {
    if (wasOffline.current && !offline) refresh();
    wasOffline.current = offline;
  }, [offline, refresh]);

  useEffect(() => {
    // "Show nearest" is a one-off view, and a list still loading is not worth keeping.
    if (at || nearestMode || !lastFetchedAt || !stops.length) return;
    lastNearby = {
      key: nearbyKey(coords, travelDirectionFilter, lineFilterKey),
      at: Date.parse(lastFetchedAt),
      commute,
      stops,
      beyondRange,
      monitoring,
      lastFetchedAt,
    };
  }, [monitoring]);

  const requestLocation = useCallback(() => {
    setGeoPhase("locating");
    setGeoMessage(null);
    locate({ fresh: true });
  }, [locate]);

  const display = useMemo(() => {
    if (!geo) {
      return { stops, monitoring };
    }
    return prepareNearbyArrivalsDisplay(
      stops,
      monitoring,
      travelDirectionFilter,
      geo,
      { now: at, monitoringLoading, routeAllowed, order: userLocationAtHub ? "soonest" : "service" },
    );
  }, [
    at,
    stops,
    monitoring,
    monitoringLoading,
    travelDirectionFilter,
    geo,
    routeAllowed,
    userLocationAtHub,
  ]);

  return {
    fixtureMode,
    scheduleReliable,
    geoPhase,
    geoMessage,
    commute,
    coords,
    stops: display.stops,
    monitoring: display.monitoring,
    monitoringLoading,
    offline,
    beyondRange,
    lastFetchedAt,
    nearbyLoading: coords
      ? nearbyLoading || geo === null
      : geoPhase === "locating",
    nearbyError,
    refresh: refreshArrivals,
    requestLocation,
    locating: geoPhase === "locating",
    nearestMode,
    atHub: userLocationAtHub,
    gpsOutsideServiceArea,
    showNearest: () => setNearestMode(true),
    geo,
  };
}