import { arrivalsNearRadiusMeters } from "@config/arrivals";
import maplibregl, { type Map as MlMap } from "maplibre-gl";

/** Drawn at this size and scaled by the GPU, so zooming never repaints the gradient. Matches .nearby-wave in map.css. */
const WAVE_BASE_PX = 512;
/** Keeps a visible pulse around the dot when the whole network is in view. */
const WAVE_MIN_PX = 64;
/** Earth's circumference over MapLibre's 512px world at zoom 0. */
const METERS_PER_PX_Z0 = 40_075_016.686 / 512;

/** On-screen width of a circle with this radius, at a latitude and zoom. */
export function waveDiameterPx(radiusMeters: number, lat: number, zoom: number): number {
  const metersPerPx = (METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  return (2 * radiusMeters) / metersPerPx;
}

function waveEl(): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  const scaler = document.createElement("div");
  scaler.className = "nearby-wave__scaler";
  for (let i = 0; i < 2; i += 1) {
    const crest = document.createElement("div");
    crest.className = "nearby-wave__crest";
    scaler.append(crest);
  }
  el.append(scaler);
  return el;
}

/**
 * Light that spreads from the location dot and fades out at the nearby search distance.
 * CSS animates it, so the map itself doesn't redraw every frame.
 */
export function createNearbyWave(map: MlMap) {
  let marker: maplibregl.Marker | null = null;
  let radiusMeters = 0;

  const resize = () => {
    if (!marker) return;
    const px = waveDiameterPx(radiusMeters, marker.getLngLat().lat, map.getZoom());
    const scaler = marker.getElement().firstElementChild as HTMLElement;
    scaler.style.transform = `scale(${Math.max(px, WAVE_MIN_PX) / WAVE_BASE_PX})`;
  };
  map.on("zoom", resize);

  /** Move or resize the wave without restarting it; a null center removes it. */
  return (center: { lon: number; lat: number } | null, nearMiles: number | null) => {
    if (!center) {
      marker?.remove();
      marker = null;
      return;
    }
    radiusMeters = arrivalsNearRadiusMeters(nearMiles);
    if (marker) {
      marker.setLngLat([center.lon, center.lat]);
    } else {
      marker = new maplibregl.Marker({
        element: waveEl(),
        className: "nearby-wave",
        anchor: "center",
        pitchAlignment: "map",
      })
        .setLngLat([center.lon, center.lat])
        .addTo(map);
    }
    resize();
  };
}
