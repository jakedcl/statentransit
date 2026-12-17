/**
 * Staten Island express (SIM) service corridor: Staten Island, Manhattan pickup
 * corridors, and the routes between. Shared by Nearby, the map, trip planner, and geocode.
 */
export const SIM_SERVICE_BOUNDS = {
  latMin: 40.48,
  latMax: 40.92,
  lonMin: -74.28,
  lonMax: -73.68,
} as const;

export function isInSimServiceArea(lat: number, lon: number): boolean {
  return (
    lat >= SIM_SERVICE_BOUNDS.latMin &&
    lat <= SIM_SERVICE_BOUNDS.latMax &&
    lon >= SIM_SERVICE_BOUNDS.lonMin &&
    lon <= SIM_SERVICE_BOUNDS.lonMax
  );
}