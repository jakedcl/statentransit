import { fetchNearbyRoutes } from "./api";

export type StartLocationResolve =
  | {
      ok: true;
      lat: number;
      lon: number;
      label: string;
      userOnStatenIsland: boolean;
    }
  | {
      ok: false;
      reason: "permission" | "unsupported" | "error";
      message: string;
    };

export async function resolvePlaceAt(
  lat: number,
  lon: number,
): Promise<StartLocationResolve> {
  try {
    const payload = await fetchNearbyRoutes(lat, lon, "from_city");
    const label = payload.placeLabel?.trim() || "Current location";
    return {
      ok: true,
      lat,
      lon,
      label,
      userOnStatenIsland: payload.userOnStatenIsland === true,
    };
  } catch {
    return {
      ok: false,
      reason: "error",
      message: "Couldn’t look up your area. Try again in a moment.",
    };
  }
}

export function readCurrentPosition(options?: {
  maximumAge?: number;
}): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: options?.maximumAge ?? 60_000,
    });
  });
}

export function geolocationFailureMessage(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) {
    return "Location is off. Turn it on in settings, or type a start address.";
  }
  return "We couldn’t get your location. Try again with better signal.";
}