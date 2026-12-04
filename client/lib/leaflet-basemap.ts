import { NYC_SERVICE_BOUNDS } from "@config/nyc-area";
import type { NetworkMapData } from "./types";

/** SIM corridor bounds (Manhattan pickup through Staten Island). */
export const SIM_MAP_BOUNDS: [[number, number], [number, number]] = [
  [NYC_SERVICE_BOUNDS.latMin, NYC_SERVICE_BOUNDS.lonMin],
  [NYC_SERVICE_BOUNDS.latMax, NYC_SERVICE_BOUNDS.lonMax],
];

const ESRI_ATTRIBUTION = "Tiles &copy; Esri";

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const ESRI_BASE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";

const ESRI_LABELS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";

/** Light basemap — Esri Canvas (no key); falls back to muted OSM on tile errors. */
export function addLightBasemapTiles(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
) {
  const base = L.tileLayer(ESRI_BASE, {
    maxZoom: 16,
    attribution: ESRI_ATTRIBUTION,
  });
  const labels = L.tileLayer(ESRI_LABELS, {
    maxZoom: 16,
    pane: "overlayPane",
  });

  let switchedToOsm = false;
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    className: "leaflet-tiles--muted",
    attribution: OSM_ATTRIBUTION,
  });

  const useOsmFallback = () => {
    if (switchedToOsm) return;
    switchedToOsm = true;
    if (map.hasLayer(base)) map.removeLayer(base);
    if (map.hasLayer(labels)) map.removeLayer(labels);
    if (!map.hasLayer(osm)) osm.addTo(map);
  };

  base.on("tileerror", useOsmFallback);
  labels.on("tileerror", useOsmFallback);

  base.addTo(map);
  labels.addTo(map);
  return base;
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
  const midLat = (SIM_MAP_BOUNDS[0][0] + SIM_MAP_BOUNDS[1][0]) / 2;
  const midLon = (SIM_MAP_BOUNDS[0][1] + SIM_MAP_BOUNDS[1][1]) / 2;
  map.setView([midLat, midLon], 10);
}

export function readNetworkMapUrlZoom(): number | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("zoom");
  if (raw == null || raw === "") return null;
  const zoom = Number(raw);
  if (!Number.isFinite(zoom)) return null;
  return Math.min(20, Math.max(4, zoom));
}

/** Fit map to SIM shapes after layout (avoids zoom ~4 when container was 0×0 at init). */
export function fitMapToNetworkShapes(
  L: typeof import("leaflet"),
  map: import("leaflet").Map,
  data: NetworkMapData,
) {
  map.invalidateSize();
  const bounds = L.latLngBounds(SIM_MAP_BOUNDS);
  if (data.shapes) {
    for (const shape of Object.values(data.shapes)) {
      for (const [lat, lon] of shape) bounds.extend([lat, lon]);
    }
  }
  const urlZoom = readNetworkMapUrlZoom();
  if (urlZoom != null) {
    map.setView(bounds.getCenter(), urlZoom);
    return;
  }
  map.fitBounds(bounds.pad(0.03), { padding: [20, 20], maxZoom: 13 });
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