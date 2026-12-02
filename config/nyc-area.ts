/**
 * Loose NYC service bounds for trip planner and geocode (SIM board/alight lives in
 * this corridor). Not a hard “Staten Island only” gate.
 */
export const NYC_SERVICE_BOUNDS = {
  latMin: 40.48,
  latMax: 40.92,
  lonMin: -74.28,
  lonMax: -73.68,
} as const;

export function isInNycServiceArea(lat: number, lon: number): boolean {
  return (
    lat >= NYC_SERVICE_BOUNDS.latMin &&
    lat <= NYC_SERVICE_BOUNDS.latMax &&
    lon >= NYC_SERVICE_BOUNDS.lonMin &&
    lon <= NYC_SERVICE_BOUNDS.lonMax
  );
}