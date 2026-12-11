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
  fetchStopsMonitoring,
} from "../lib/api";
import { prepareNearbyArrivalsDisplay } from "../lib/nearby-feed-display";
import type { GtfsGeoBundle, NearbySimStop, StopMonitoringPayload } from "../lib/types";
import { applyDeviceGpsFix, deviceGpsFromCoords } from "../lib/device-gps";
import { useScene } from "../shell/scene";
import {
  isCustomUserLocation,
  readUserLocation,
  saveNearMeWalkContext,
} from "../lib/user-location";
import { useOnlineStatus } from "./useOnlineStatus";
import { useVisiblePolling } from "./useVisiblePolling";

const NEARBY_POLL_MS = 30_000;
const LOCATION_STALE_MS = 2 * 60_000;

export type ArrivalsGeoPhase =
  | "locating"
  | "ready"
  | "denied"
  | "unavailable";

export function useArrivalsFeed() {
  const {
    travelDirectionFilter: layersDirectionFilter,
    lineFilter,
    userLocation,
    userLocationIsCustom,
    userLocationAtHub,
    setScene,
  } = useScene();
  // The Downtown hub is for catching a bus home: always Staten Island-bound there.
  const travelDirectionFilter: TravelDirectionFilter = userLocationAtHub
    ? "to_staten_island"
    : layersDirectionFilter;
  const lineFilterKey = lineFilter.join(",");
  const routeAllowed = useMemo(() => lineFilterPredicate(lineFilter), [lineFilterKey]);
  const customLocationRef = useRef(userLocationIsCustom);
  customLocationRef.current = userLocationIsCustom;
  const [fixtureMode, setFixtureMode] = useState(false);
  const [scheduleReliable, setScheduleReliable] = useState(true);
  const [geo, setGeo] = useState<GtfsGeoBundle | null>(null);
  const initial = readUserLocation();
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(
    initial ? { lat: initial.lat, lon: initial.lon } : null,
  );
  const [geoPhase, setGeoPhase] = useState<ArrivalsGeoPhase>(coords ? "ready" : "locating");
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [commute, setCommute] = useState<CommuteDirection | null>(null);
  const [stops, setStops] = useState<NearbySimStop[]>([]);
  const [monitoring, setMonitoring] = useState<Partial<Record<string, StopMonitoringPayload | null>>>({});
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [beyondRange, setBeyondRange] = useState(false);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const latestNearbyRequest = useRef(0);
  const [nearestMode, setNearestMode] = useState(false);
  const offline = useOnlineStatus();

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

  useEffect(() => {
    if (!userLocation) return;
    setCoords({ lat: userLocation.lat, lon: userLocation.lon });
    setGeoPhase("ready");
    setGeoMessage(null);
  }, [userLocation?.lat, userLocation?.lon]);

  useEffect(() => {
    if (coords) return;
    if (!navigator.geolocation) {
      setGeoPhase("unavailable");
      setGeoMessage("This browser can’t share location.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const fix = deviceGpsFromCoords(pos.coords);
        if (fix) {
          applyDeviceGpsFix(setScene, fix, {
            updateUserLocation: !customLocationRef.current,
          });
          setCoords({ lat: fix.lat, lon: fix.lon });
        } else {
          setCoords({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          });
        }
        setGeoPhase("ready");
        setGeoMessage(null);
      },
      (err) => {
        setGeoPhase("denied");
        setGeoMessage(
          err.code === err.PERMISSION_DENIED
            ? "Location is off. Turn it on in settings to see nearby stops."
            : "We couldn’t get your location. Try again with signal.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }, [coords, setScene]);

  const loadNearby = useCallback(async () => {
    if (!coords || !geo) return;
    const request = ++latestNearbyRequest.current;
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

      const ids = payload.stops.map((stop) => stop.stopId);
      setMonitoringLoading(ids.length > 0);
      const batch = await fetchStopsMonitoring(ids);
      if (request !== latestNearbyRequest.current) return;
      setLastFetchedAt(new Date().toISOString());
      setMonitoring((previous) => ({ ...previous, ...batch }));
    } catch (error) {
      if (request === latestNearbyRequest.current) {
        setStops([]);
        setMonitoring({});
      }
      throw error;
    } finally {
      if (request === latestNearbyRequest.current) setMonitoringLoading(false);
    }
  }, [coords, nearestMode, geo, travelDirectionFilter, routeAllowed]);

  const {
    loading: nearbyLoading,
    error: nearbyError,
    refresh,
  } = useVisiblePolling(loadNearby, NEARBY_POLL_MS, [
    coords?.lat,
    coords?.lon,
    nearestMode,
    geo,
    travelDirectionFilter,
    lineFilterKey,
  ]);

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

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoPhase("unavailable");
      setGeoMessage("This browser can't share location.");
      return;
    }
    setGeoPhase("locating");
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const fix = deviceGpsFromCoords(pos.coords);
        if (fix) {
          applyDeviceGpsFix(setScene, fix, { updateUserLocation: true });
          setCoords({ lat: fix.lat, lon: fix.lon });
        }
        setGeoPhase("ready");
        setGeoMessage(null);
        refresh();
      },
      (err) => {
        setGeoPhase("denied");
        setGeoMessage(
          err.code === err.PERMISSION_DENIED
            ? "Location is off."
            : "Couldn't get your location.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }, [refresh, setScene]);

  const display = useMemo(() => {
    if (!geo) {
      return { stops, monitoring };
    }
    return prepareNearbyArrivalsDisplay(
      stops,
      monitoring,
      travelDirectionFilter,
      geo,
      { monitoringLoading, routeAllowed, order: userLocationAtHub ? "soonest" : "service" },
    );
  }, [
    stops,
    monitoring,
    monitoringLoading,
    travelDirectionFilter,
    geo,
    routeAllowed,
    userLocationAtHub,
  ]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const stored = readUserLocation();
      if (!stored?.at || isCustomUserLocation(stored)) return;
      const age = Date.now() - new Date(stored.at).getTime();
      if (age >= LOCATION_STALE_MS) requestLocation();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [requestLocation]);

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
    refresh,
    requestLocation,
    locating: geoPhase === "locating",
    nearestMode,
    atHub: userLocationAtHub,
    showNearest: () => setNearestMode(true),
    geo,
  };
}