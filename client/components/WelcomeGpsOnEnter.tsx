import { useEffect, useRef } from "preact/hooks";
import { consumePendingWelcomeGps } from "../lib/welcome";
import { applyDeviceGpsFix, deviceGpsFromCoords } from "../lib/device-gps";
import { locateDevice } from "../lib/device-position";
import { applyOutOfAreaGpsFallback } from "../lib/service-area-fallback";
import { useScene } from "../shell/scene";

/** After the welcome CTA, request GPS once the main map shell is mounted. */
export function WelcomeGpsOnEnter() {
  const { setScene } = useScene();
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !consumePendingWelcomeGps()) return;
    started.current = true;
    let centered = false;
    const stop = locateDevice({
      onFix: (coords) => {
        const fix = deviceGpsFromCoords(coords);
        if (!fix) {
          applyOutOfAreaGpsFallback(setScene);
          return;
        }
        applyDeviceGpsFix(setScene, fix, {
          updateUserLocation: true,
          ...(centered ? {} : { focus: { lat: fix.lat, lon: fix.lon, zoom: 14 } }),
        });
        centered = true;
      },
      onFail: () => {
        /* Home still opens; rider can use the locate button. */
      },
    });
    return () => stop();
  }, [setScene]);

  return null;
}