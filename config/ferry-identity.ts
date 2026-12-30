/** Stable id for a live ferry boat: vehicle id when the feed has one, else trip id. */
export type FerryVehicleIdentityLike = {
  vehicleId?: string | null;
  tripId?: string | null;
  id?: string | null;
};

export function ferryVehicleKey(vehicle: FerryVehicleIdentityLike): string {
  const vehicleId = vehicle.vehicleId?.trim() || vehicle.id?.trim();
  if (vehicleId) return vehicleId;
  return vehicle.tripId?.trim() || "";
}

/** True when `selectedId` names this boat by vehicle id or trip id. */
export function matchesFerryVehicle(
  vehicle: FerryVehicleIdentityLike,
  selectedId: string | null | undefined,
): boolean {
  const wanted = selectedId?.trim();
  if (!wanted) return false;
  const vehicleId = vehicle.vehicleId?.trim() || vehicle.id?.trim();
  const tripId = vehicle.tripId?.trim();
  return vehicleId === wanted || tripId === wanted || ferryVehicleKey(vehicle) === wanted;
}
