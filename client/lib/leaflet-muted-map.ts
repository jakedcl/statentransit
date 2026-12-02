import { NYC_SERVICE_BOUNDS } from "@config/nyc-area";

/** SIM corridor bounds (Manhattan pickup through Staten Island). */
export const SIM_MAP_BOUNDS: [[number, number], [number, number]] = [
  [NYC_SERVICE_BOUNDS.latMin, NYC_SERVICE_BOUNDS.lonMin],
  [NYC_SERVICE_BOUNDS.latMax, NYC_SERVICE_BOUNDS.lonMax],
];

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export function addMutedOsmTiles(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
) {
  return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    className: "leaflet-tiles--muted",
    attribution: OSM_ATTRIBUTION,
  }).addTo(map);
}

export function clampMapToServiceArea(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
) {
  map.setMaxBounds(L.latLngBounds(SIM_MAP_BOUNDS).pad(0.06));
}

/** Focus on user when known; otherwise SIM service corridor (not world view). */
export function setInitialMapView(
  map: import("leaflet").Map,
  opts?: { lat?: number; lon?: number; zoom?: number },
) {
  if (
    opts?.lat != null &&
    opts?.lon != null &&
    Number.isFinite(opts.lat) &&
    Number.isFinite(opts.lon)
  ) {
    map.setView([opts.lat, opts.lon], opts.zoom ?? 14);
    return;
  }
  map.fitBounds(SIM_MAP_BOUNDS, { padding: [12, 12] });
}

export function zoomControlCorner(): "topleft" | "topright" | "bottomright" {
  if (typeof window === "undefined") return "topleft";
  return window.matchMedia("(min-width: 1024px)").matches
    ? "topright"
    : "topleft";
}

export function addZoomControl(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
) {
  return L.control.zoom({ position: zoomControlCorner() }).addTo(map);
}