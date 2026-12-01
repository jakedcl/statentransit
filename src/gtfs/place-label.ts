import {
  formatNearMePlaceLabel,
  haversineMeters,
} from "../../config/place-label";
import type { GtfsScheduleBundle } from "./schedule-data";

export function findNearestGtfsStop(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
): { stopId: string; name: string; distanceMeters: number } | null {
  const stops = bundle.stops ?? {};
  let best: { stopId: string; name: string; distanceMeters: number } | null =
    null;
  for (const [stopId, stop] of Object.entries(stops)) {
    if (!stop) continue;
    const distanceMeters = haversineMeters(lat, lon, stop.lat, stop.lon);
    if (!best || distanceMeters < best.distanceMeters) {
      best = { stopId, name: stop.name, distanceMeters };
    }
  }
  return best;
}

export function localPlaceLabel(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
): string {
  const nearest = findNearestGtfsStop(bundle, lat, lon);
  return formatNearMePlaceLabel({
    lat,
    lon,
    nearestStopName: nearest?.name,
  });
}

const NOMINATIM_TIMEOUT_MS = 900;

export async function resolvePlaceLabel(
  bundle: GtfsScheduleBundle,
  lat: number,
  lon: number,
  tryRemote: () => Promise<string | null>,
): Promise<{ label: string; source: "gtfs" | "nominatim" }> {
  const local = localPlaceLabel(bundle, lat, lon);
  try {
    const remote = await Promise.race<string | null>([
      tryRemote(),
      new Promise((resolve) => setTimeout(() => resolve(null), NOMINATIM_TIMEOUT_MS)),
    ]);
    if (remote?.trim()) {
      return { label: remote.trim(), source: "nominatim" };
    }
  } catch {
    /* use local */
  }
  return { label: local, source: "gtfs" };
}