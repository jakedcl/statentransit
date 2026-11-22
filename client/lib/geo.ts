export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

import { walkMinutesForDistance } from "@config/walking";

const METERS_PER_MILE = 1609.344;

export function walkMinutesFromMeters(meters: number): number {
  return walkMinutesForDistance(meters);
}

export function formatDistanceImperial(meters: number): string {
  if (meters < 400) return `${Math.round(meters * 3.28084)} ft`;
  return `${(meters / METERS_PER_MILE).toFixed(1)} mi`;
}