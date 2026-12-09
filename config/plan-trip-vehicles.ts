export function planShapeFromOption(option: {
  routeShortName: string;
  directionId: 0 | 1;
  boardStopId: string;
  pathStopIds: string[];
  patternStopIds?: string[];
}): PlanTripShape {
  const patternStopIds =
    option.patternStopIds?.length ? option.patternStopIds : option.pathStopIds;
  return {
    routeShortName: option.routeShortName,
    directionId: option.directionId,
    boardStopId: option.boardStopId,
    pathStopIds: option.pathStopIds,
    patternStopIds,
  };
}

export type PlanTripShape = {
  routeShortName: string;
  directionId: 0 | 1;
  boardStopId: string;
  pathStopIds: string[];
  patternStopIds: string[];
};

/** Vehicle fields used to decide if a bus belongs on a planned trip map/cards. */
export type PlanVehicleInput = {
  routeShortName?: string;
  route?: string;
  directionId?: 0 | 1 | null;
  nextStopId?: string | null;
  trackingState?: string;
  minutesAway?: number | null;
  numberOfStopsAway?: number | null;
  proximityText?: string | null;
};

function routeShort(v: PlanVehicleInput): string | null {
  const r = v.routeShortName?.trim() || v.route?.trim();
  return r || null;
}

function stopIndex(pattern: string[], stopId: string | null | undefined): number {
  if (!stopId) return -1;
  return pattern.indexOf(stopId.trim());
}

/**
 * Live bus on the plan route/direction whose next stop is still at or before this card's board
 * stop along the trip pattern (has not passed the boarding stop).
 */
export function isPlanApproachingBus(
  vehicle: PlanVehicleInput,
  plan: PlanTripShape,
): boolean {
  if (vehicle.trackingState && vehicle.trackingState !== "live") return false;
  if (routeShort(vehicle) !== plan.routeShortName) return false;
  if (vehicle.directionId === 0 || vehicle.directionId === 1) {
    if (vehicle.directionId !== plan.directionId) return false;
  }
  const pattern =
    plan.patternStopIds.length >= 2 ? plan.patternStopIds : plan.pathStopIds;
  const boardIdx = stopIndex(pattern, plan.boardStopId);
  if (boardIdx < 0) return false;
  const nextIdx = stopIndex(pattern, vehicle.nextStopId);
  if (nextIdx < 0) return false;
  return nextIdx <= boardIdx;
}

/** Minutes / stops away relative to this card's boarding stop (for timeline rows). */
export function vehicleRelativeToBoard<T extends PlanVehicleInput>(
  vehicle: T,
  plan: PlanTripShape,
): T {
  const pattern =
    plan.patternStopIds.length >= 2 ? plan.patternStopIds : plan.pathStopIds;
  const boardIdx = stopIndex(pattern, plan.boardStopId);
  const nextIdx = stopIndex(pattern, vehicle.nextStopId);
  if (boardIdx < 0 || nextIdx < 0 || nextIdx > boardIdx) return vehicle;
  const stopsAway = boardIdx - nextIdx;
  const MIN_PER_STOP = 2.5;
  let minutesAway = vehicle.minutesAway;
  if (stopsAway <= 0) {
    if (typeof minutesAway !== "number" || !Number.isFinite(minutesAway)) {
      minutesAway = 0.5;
    }
  } else if (
    typeof minutesAway === "number" &&
    Number.isFinite(minutesAway) &&
    typeof vehicle.numberOfStopsAway === "number" &&
    vehicle.numberOfStopsAway > 0
  ) {
    minutesAway = Math.max(
      (minutesAway / vehicle.numberOfStopsAway) * stopsAway,
      stopsAway * MIN_PER_STOP,
    );
  } else {
    minutesAway = stopsAway * MIN_PER_STOP;
  }
  const proximityText =
    stopsAway === 0
      ? "Approaching"
      : stopsAway === 1
        ? "1 stop away"
        : `${stopsAway} stops away`;
  return {
    ...vehicle,
    minutesAway,
    numberOfStopsAway: stopsAway,
    proximityText,
  };
}

export function filterPlanApproachingBuses<T extends PlanVehicleInput>(
  vehicles: T[],
  plan: PlanTripShape,
): T[] {
  return vehicles
    .filter((v) => isPlanApproachingBus(v, plan))
    .map((v) => vehicleRelativeToBoard(v, plan));
}