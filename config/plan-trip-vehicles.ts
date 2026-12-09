export type PlanTripShape = {
  routeShortName: string;
  directionId: 0 | 1;
  boardStopId: string;
  pathStopIds: string[];
};

/** Vehicle fields used to decide if a bus belongs on a planned trip map/cards. */
export type PlanVehicleInput = {
  routeShortName?: string;
  route?: string;
  directionId?: 0 | 1 | null;
  nextStopId?: string | null;
  trackingState?: string;
};

function routeShort(v: PlanVehicleInput): string | null {
  const r = v.routeShortName?.trim() || v.route?.trim();
  return r || null;
}

/**
 * Live bus on the plan route and direction that has not passed the boarding stop.
 * `pathStopIds` starts at the board stop; a bus past board has its next stop later on that slice.
 */
export function isPlanApproachingBus(
  vehicle: PlanVehicleInput,
  plan: PlanTripShape,
): boolean {
  if (vehicle.trackingState && vehicle.trackingState !== "live") return false;
  if (routeShort(vehicle) !== plan.routeShortName) return false;
  if (
    vehicle.directionId === 0 ||
    vehicle.directionId === 1
  ) {
    if (vehicle.directionId !== plan.directionId) return false;
  }
  const nextId = vehicle.nextStopId?.trim();
  if (!nextId) return true;
  const idx = plan.pathStopIds.indexOf(nextId);
  if (idx < 0) return true;
  return idx === 0;
}

export function filterPlanApproachingBuses<T extends PlanVehicleInput>(
  vehicles: T[],
  plan: PlanTripShape,
): T[] {
  return vehicles.filter((v) => isPlanApproachingBus(v, plan));
}