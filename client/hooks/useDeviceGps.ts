import { useCallback, useEffect, useRef } from "preact/hooks";
import { applyDeviceGpsFix, deviceGpsFromCoords, gpsFixIsRecent } from "../lib/device-gps";
import { locateDevice } from "../lib/device-position";
import { applyOutOfAreaGpsFallback } from "../lib/service-area-fallback";
import { isCustomUserLocation, readUserLocation } from "../lib/user-location";
import { useScene } from "../shell/scene";

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 30_000,
  timeout: 20_000,
};
/** A phone lying still may send nothing, so ask now and then while the app is on screen. */
const CHECK_MS = 60_000;

/**
 * Keeps `deviceGps` in sync with the device and mirrors into `userLocation`
 * when the rider is not using a saved custom pin.
 *
 * Asks again whenever the app comes back on screen. Until a recent reading arrives,
 * `gpsState` says the dot is only where you last were.
 */
export function useDeviceGps() {
  const scene = useScene();
  const { setScene } = scene;
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  /** Set once the device may be asked without surprising anyone with a permission prompt. */
  const allowedRef = useRef(false);
  const watchIdRef = useRef<number | null>(null);
  const stopAskingRef = useRef<(() => void) | null>(null);
  const askingRef = useRef(false);

  const onCoords = useCallback((coords: GeolocationCoordinates) => {
    const { userLocationIsCustom, gpsOutsideServiceArea } = sceneRef.current;
    const fix = deviceGpsFromCoords(coords);
    if (fix) {
      // A stand-in spot shown because you were out of the area gives way once you are back in it.
      applyDeviceGpsFix(setScene, fix, {
        updateUserLocation: !userLocationIsCustom || gpsOutsideServiceArea,
      });
    } else if (!userLocationIsCustom) {
      applyOutOfAreaGpsFallback(setScene, { keepView: true });
    } else {
      setScene({ deviceGps: null });
    }
  }, [setScene]);

  const ask = useCallback(() => {
    stopAskingRef.current?.();
    askingRef.current = true;
    stopAskingRef.current = locateDevice(
      {
        onFix: (coords) => {
          askingRef.current = false;
          onCoords(coords);
        },
        onFail: (failure) => {
          askingRef.current = false;
          if (gpsFixIsRecent(sceneRef.current.deviceGps)) return;
          setScene({ gpsState: failure === "denied" ? "denied" : "lost" });
        },
      },
      { quickMaxAgeMs: 30_000 },
    );
  }, [onCoords, setScene]);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current != null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current = null;
  }, []);

  /** Phones pause a watch in the background and may not resume it, so it starts over each time. */
  const startWatch = useCallback(() => {
    stopWatch();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => onCoords(pos.coords),
      () => undefined,
      WATCH_OPTIONS,
    );
  }, [onCoords, stopWatch]);

  const start = useCallback(() => {
    if (allowedRef.current) return;
    allowedRef.current = true;
    startWatch();
    ask();
  }, [ask, startWatch]);

  useEffect(() => {
    if (!navigator.geolocation) {
      setScene({ gpsState: "lost" });
      return;
    }
    let status: PermissionStatus | null = null;
    let gone = false;
    const onPermission = () => {
      if (status?.state === "granted") start();
    };
    const stored = readUserLocation();
    if ((stored && !isCustomUserLocation(stored)) || !navigator.permissions) {
      start();
    } else {
      void navigator.permissions
        .query({ name: "geolocation" })
        .then((result) => {
          if (gone) return;
          status = result;
          onPermission();
          status.addEventListener("change", onPermission);
        })
        .catch(() => {
          if (!gone) start();
        });
    }

    const onVisible = () => {
      if (document.visibilityState !== "visible") {
        stopWatch();
        return;
      }
      if (!allowedRef.current) return;
      if (!gpsFixIsRecent(sceneRef.current.deviceGps)) setScene({ gpsState: "checking" });
      startWatch();
      ask();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      const { deviceGps, userLocationIsCustom } = sceneRef.current;
      if (!allowedRef.current || userLocationIsCustom || document.visibilityState !== "visible") return;
      if (deviceGps && Date.now() - deviceGps.at < CHECK_MS) return;
      ask();
    }, CHECK_MS);

    return () => {
      gone = true;
      status?.removeEventListener("change", onPermission);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      stopAskingRef.current?.();
      stopWatch();
      allowedRef.current = false;
    };
  }, [ask, setScene, start, startWatch, stopWatch]);

  // "Try again" sets `checking`; any other way in has already asked.
  useEffect(() => {
    if (scene.gpsState === "checking" && allowedRef.current && !askingRef.current) ask();
  }, [scene.gpsState, ask]);

  // Someone allowed location from a button: keep following from there. Safari doesn't report it.
  const located = scene.deviceGps !== null || scene.gpsOutsideServiceArea;
  useEffect(() => {
    if (located) start();
  }, [located, start]);
}
