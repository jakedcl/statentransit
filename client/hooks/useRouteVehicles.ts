import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { fetchNetworkVehicles, fetchRouteVehicles } from "../lib/api";
import { routeVehiclesFromNetworkFeed } from "../lib/route-vehicle-compact";
import type { VehicleMonitoringPayload } from "../lib/types";
import { useScene } from "../shell/scene";
import { usePolling } from "./usePolling";

/**
 * Prefer the map’s shared `/api/vehicles` feed; poll per-route only when the
 * network bundle is loaded but has no rows for this route (fixture/e2e mocks).
 */
export function useRouteVehicles(routeId: string): {
  data: VehicleMonitoringPayload | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
} {
  const { networkVehicles, networkVehiclesFetchedAt, setScene } = useScene();
  const [fallback, setFallback] = useState<VehicleMonitoringPayload | null>(null);

  const fromNetwork = useMemo(
    () => routeVehiclesFromNetworkFeed(routeId, networkVehicles, networkVehiclesFetchedAt),
    [routeId, networkVehicles, networkVehiclesFetchedAt],
  );

  const networkSettled = networkVehicles !== null;
  const useNetwork = (fromNetwork?.vehicles.length ?? 0) > 0;

  const { loading: polling, error: pollError, refresh: refreshPoll } = usePolling(
    async () => {
      if (useNetwork) return;
      if (!networkSettled) return;
      setFallback(await fetchRouteVehicles(routeId));
    },
    [routeId, useNetwork, networkSettled],
  );

  const refresh = useCallback(() => {
    void fetchNetworkVehicles()
      .then((payload) => {
        setScene({
          networkVehicles: payload.vehicles,
          networkVehiclesFetchedAt: payload.fetchedAt,
        });
      })
      .catch(() => undefined);
    refreshPoll();
  }, [refreshPoll, setScene]);

  useEffect(() => {
    if (useNetwork) setFallback(null);
  }, [useNetwork]);

  const data = useNetwork ? fromNetwork : fallback;
  const loading =
    !networkSettled || ((!data || data.vehicles.length === 0) && polling && !useNetwork);

  return {
    data,
    loading,
    error: pollError,
    refresh,
  };
}