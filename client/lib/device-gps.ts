import { isInSimServiceArea } from "@config/sim-service-area";
import type { Feature, Polygon } from "geojson";
import type { SceneFocus, SceneState } from "../shell/scene";
import { saveGpsUserLocation } from "./user-location";

export type DeviceGpsFix = {
  lat: number;
  lon: number;
  accuracyMeters: number;
  /** Degrees clockwise from true north; null when the device did not report heading. */
  heading: number | null;
  /** When we heard it (ms). */
  at: number;
};

/**
 * `live`: a recent reading. `checking`: asking the device now, and the last one is old.
 * `lost`: it didn't answer. `denied`: location is turned off for this site.
 */
export type GpsState = "live" | "checking" | "lost" | "denied";

/** Older than this, the dot goes gray until the device answers again. */
export const GPS_RECENT_MS = 2 * 60_000;

export function gpsFixIsRecent(fix: DeviceGpsFix | null, now = Date.now()): boolean {
  return fix != null && now - fix.at < GPS_RECENT_MS;
}

export const MIN_ACCURACY_CIRCLE_METERS = 8;
export const MAX_ACCURACY_CIRCLE_METERS = 4_000;

export function shouldShowGpsAccuracyCircle(accuracyMeters: number): boolean {
  return (
    accuracyMeters >= MIN_ACCURACY_CIRCLE_METERS &&
    accuracyMeters <= MAX_ACCURACY_CIRCLE_METERS
  );
}

export function deviceGpsFromCoords(
  coords: GeolocationCoordinates,
): DeviceGpsFix | null {
  const { latitude, longitude, accuracy, heading } = coords;
  if (!isInSimServiceArea(latitude, longitude)) return null;
  const accuracyMeters = Number.isFinite(accuracy) ? Math.max(0, accuracy) : 0;
  const headingDeg =
    heading != null && Number.isFinite(heading) ? heading : null;
  return {
    lat: latitude,
    lon: longitude,
    accuracyMeters,
    heading: headingDeg,
    at: Date.now(),
  };
}

export type ApplyDeviceGpsOptions = {
  /** When true, also updates commute/nearby `userLocation` and clears a custom pin. */
  updateUserLocation: boolean;
  focus?: SceneFocus;
};

/** Single entry point for a live GPS fix from any caller (button, feed, map bootstrap). */
export function applyDeviceGpsFix(
  setScene: (patch: Partial<SceneState>) => void,
  fix: DeviceGpsFix,
  options: ApplyDeviceGpsOptions,
): void {
  if (options.updateUserLocation) {
    saveGpsUserLocation(fix.lat, fix.lon);
  }
  const patch: Partial<SceneState> = { deviceGps: fix, gpsState: "live" };
  if (options.updateUserLocation) {
    patch.userLocation = { lat: fix.lat, lon: fix.lon };
    patch.userLocationIsCustom = false;
    patch.userLocationAtHub = false;
    patch.gpsOutsideServiceArea = false;
    patch.locationPick = null;
  }
  if (options.focus) patch.focus = options.focus;
  setScene(patch);
}

const EARTH_RADIUS_M = 6_371_000;

/** Rough geodesic circle for an accuracy ring (meters). */
export function accuracyCirclePolygon(
  lon: number,
  lat: number,
  radiusMeters: number,
  steps = 64,
): Feature<Polygon> {
  const latRad = (lat * Math.PI) / 180;
  const angular = radiusMeters / EARTH_RADIUS_M;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const bearing = (i / steps) * 2 * Math.PI;
    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(angular) +
        Math.cos(latRad) * Math.sin(angular) * Math.cos(bearing),
    );
    const lon2 =
      (lon * Math.PI) / 180 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(latRad),
        Math.cos(angular) - Math.sin(latRad) * Math.sin(lat2),
      );
    ring.push([(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}