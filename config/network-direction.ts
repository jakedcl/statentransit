/** GTFS direction_id on Staten Island SIM routes (see config/favorites GTFS_DIRECTION_ID). */
export function networkDirectionLabel(directionId: number): string {
  return directionId === 1 ? "To Staten Island" : "To Manhattan";
}