import { busMarkerCssVars } from "@config/bus-marker";

export function applyBusMarkerHostVars(host: HTMLElement, zoom: number): void {
  const vars = busMarkerCssVars(zoom);
  for (const [key, value] of Object.entries(vars)) {
    host.style.setProperty(key, value);
  }
}