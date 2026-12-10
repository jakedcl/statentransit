import { useEffect, useRef } from "preact/hooks";
import {
  applyDeviceGpsFix,
  deviceGpsFromCoords,
} from "../lib/device-gps";
import { isCustomUserLocation, readUserLocation } from "../lib/user-location";
import { useScene } from "../shell/scene";

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 60_000,
  timeout: 20_000,
};

/**
 * Keeps `deviceGps` in sync with the device and mirrors into `userLocation`
 * when the rider is not using a saved custom pin.
 */
export function useDeviceGps() {
  const { setScene, userLocationIsCustom } = useScene();
  const customRef = useRef(userLocationIsCustom);
  customRef.current = userLocationIsCustom;
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) return;

    const onPosition = (pos: GeolocationPosition) => {
      const fix = deviceGpsFromCoords(pos.coords);
      if (!fix) return;
      applyDeviceGpsFix(setScene, fix, {
        updateUserLocation: !customRef.current,
      });
    };

    const startWatch = () => {
      if (watchIdRef.current != null) return;
      watchIdRef.current = navigator.geolocation.watchPosition(
        onPosition,
        () => undefined,
        WATCH_OPTIONS,
      );
    };

    const onGranted = () => {
      navigator.geolocation.getCurrentPosition(onPosition, () => undefined, {
        ...WATCH_OPTIONS,
        timeout: 2_500,
      });
      startWatch();
    };

    const stored = readUserLocation();
    if (stored && !isCustomUserLocation(stored)) {
      onGranted();
      return () => {
        if (watchIdRef.current != null) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
      };
    }

    if (navigator.permissions) {
      void navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => {
          if (status.state === "granted") onGranted();
          status.addEventListener("change", () => {
            if (status.state === "granted") onGranted();
          });
        })
        .catch(() => onGranted());
    } else {
      onGranted();
    }

    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [setScene]);
}