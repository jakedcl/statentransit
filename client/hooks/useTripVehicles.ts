import { useMemo, useState } from "preact/hooks";
import { vehicleKey } from "@config/arrival-identity";
import { NETWORK_VEHICLES_POLL_MS } from "@config/network-map";
import {
  filterPlanApproachingBuses,
  planShapeFromOption,
} from "@config/plan-trip-vehicles";
import type { Trip } from "@planner";
import { fetchRouteVehicles } from "../lib/api";
import { rideView } from "../lib/plan-trip";
import { routeVehicleToCompact } from "../lib/route-vehicle-compact";
import { vehicleProgressScore } from "../lib/mta-label";
import type { CompactNetworkVehicle, VehiclePosition } from "../lib/types";
import { useAdaptivePolling } from "./useAdaptivePolling";

const MAX_LIVE_BUSES = 3;

export type TripVehicles = {
  approaching: VehiclePosition[];
  compact: CompactNetworkVehicle[];
};

const EMPTY: TripVehicles = { approaching: [], compact: [] };

/** One poll for the open trip's approaching buses, shared by the card and the map. */
export function useTripVehicles(trip: Trip | null): TripVehicles {
  const [rows, setRows] = useState<VehiclePosition[]>([]);
  const ride = useMemo(
    () => (trip?.legs.length ? rideView(trip) : null),
    [trip],
  );
  const route = ride?.routeShortName ?? "";
  const boardStopId = ride?.boardStopId ?? "";
  const directionId = ride?.directionId ?? 0;

  useAdaptivePolling(
    async () => {
      if (!route) {
        setRows([]);
        return;
      }
      const payload = await fetchRouteVehicles(route);
      setRows(payload.vehicles ?? []);
    },
    NETWORK_VEHICLES_POLL_MS,
    [route, boardStopId, directionId],
    false,
  );

  return useMemo(() => {
    if (!ride) return EMPTY;
    const plan = planShapeFromOption(ride);
    const approaching = filterPlanApproachingBuses(rows, plan)
      .filter((vehicle) => vehicle.trackingState === "live")
      .sort((a, b) => vehicleProgressScore(a) - vehicleProgressScore(b))
      .slice(0, MAX_LIVE_BUSES);
    const compact = approaching
      .map((vehicle) => routeVehicleToCompact(vehicle, ride.routeShortName))
      .filter((vehicle): vehicle is CompactNetworkVehicle => vehicle !== null);
    const seen = new Set<string>();
    return {
      approaching,
      compact: compact.filter((vehicle) => {
        const key = vehicleKey(vehicle);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
    };
  }, [ride, rows]);
}
