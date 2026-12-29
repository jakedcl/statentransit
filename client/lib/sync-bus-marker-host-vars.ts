import { busMarkerCssVars, busMarkerZoomScale } from "@config/bus-marker";

/** Under a pixel of disc size: too small to see, but it skips most frames of a pinch. */
const SCALE_STEP = 0.02;

const appliedScale = new WeakMap<HTMLElement, number>();

/** Size the bus markers for a zoom level. Every write restyles all of them, so write rarely. */
export function applyBusMarkerHostVars(host: HTMLElement, zoom: number): void {
  const scale = busMarkerZoomScale(zoom);
  const applied = appliedScale.get(host);
  if (applied !== undefined && Math.abs(applied - scale) < SCALE_STEP) return;
  appliedScale.set(host, scale);
  for (const [key, value] of Object.entries(busMarkerCssVars(zoom))) {
    host.style.setProperty(key, value);
  }
}
