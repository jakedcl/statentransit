import { useCallback, useEffect, useState } from "preact/hooks";
import type { CommuteDirection } from "@config/favorites";
import { fetchHealth, fetchStopsNearby } from "../lib/api";
import type { NearbySimStop } from "../lib/types";
import {
  readUserLocation,
  saveNearMeWalkContext,
  saveUserLocation,
} from "../lib/user-location";
import { useVisiblePolling } from "./useVisiblePolling";

const NEARBY_POLL_MS = 30_000;

export type ArrivalsGeoPhase =
  | "locating"
  | "ready"
  | "denied"
  | "unavailable";

export function useArrivalsFeed() {
  const [fixtureMode, setFixtureMode] = useState(false);
  const [geoPhase, setGeoPhase] = useState<ArrivalsGeoPhase>("locating");
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(
    null,
  );
  const [commute, setCommute] = useState<CommuteDirection | null>(null);
  const [stops, setStops] = useState<NearbySimStop[]>([]);
  const [offline, setOffline] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );

  useEffect(() => {
    void fetchHealth()
      .then((h) => setFixtureMode(h.fixtureMode))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const stored = readUserLocation();
    if (stored) {
      setCoords({ lat: stored.lat, lon: stored.lon });
      setGeoPhase("ready");
      return;
    }
    if (!navigator.geolocation) {
      setGeoPhase("unavailable");
      setGeoMessage("This browser can’t share location.");
      return;
    }
    setGeoPhase("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveUserLocation(pos.coords.latitude, pos.coords.longitude);
        setCoords({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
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
  }, []);

  const loadNearby = useCallback(async () => {
    if (!coords) return;
    const payload = await fetchStopsNearby(coords.lat, coords.lon);
    setCommute(payload.commute);
    setStops(payload.stops);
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
  }, [coords]);

  const {
    loading: nearbyLoading,
    error: nearbyError,
    refresh,
  } = useVisiblePolling(loadNearby, NEARBY_POLL_MS, [coords?.lat, coords?.lon]);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoPhase("unavailable");
      return;
    }
    setGeoPhase("locating");
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        saveUserLocation(pos.coords.latitude, pos.coords.longitude);
        setCoords({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
        setGeoPhase("ready");
        refresh();
      },
      () => {
        setGeoPhase("denied");
        setGeoMessage("Location is still off. Check browser or OS settings.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }, [refresh]);

  return {
    fixtureMode,
    geoPhase,
    geoMessage,
    commute,
    coords,
    stops,
    offline,
    nearbyLoading: coords ? nearbyLoading : geoPhase === "locating",
    nearbyError,
    refresh,
    requestLocation,
  };
}