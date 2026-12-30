import { useCallback, useMemo, useState } from "preact/hooks";
import { fetchNetworkVehicles, fetchRouteVehicles } from "../lib/api";
import { routeVehiclesFromNetworkFeed } from "../lib/route-vehicle-compact";
import type { VehicleMonitoringPayload } from "../lib/types";
import { useScene } from "../shell/scene";
import { usePolling } from "./usePolling";

/**
 * Route sheet data: poll `/api/routes/:id/vehicles` (one upstream call, fast cache hit).
 * The network bundle enriches refresh but is not required for the card or map on route pages.
 */
export function useRouteVehicles(routeId: string, idleBackoff = true): {
  data: VehicleMonitoringPayload | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
} {
  const { networkVehicles, networkVehiclesFetchedAt, setScene } = useScene();
  const [routePayload, setRoutePayload] = useState<VehicleMonitoringPayload | null>(null);

  const fromNetwork = useMemo(
    () => routeVehiclesFromNetworkFeed(routeId, networkVehicles, networkVehiclesFetchedAt),
    [routeId, networkVehicles, networkVehiclesFetchedAt],
  );

  const { loading: polling, error: pollError, refresh: refreshPoll } = usePolling(
    async () => {
      setRoutePayload(await fetchRouteVehicles(routeId));
    },
    [routeId],
    idleBackoff,
  );

  const refresh = useCallback(() => {
    void fetchNetworkVehicles()
      .then((payload) => {
        if (payload.error || payload.feedStatus === "operator_failed") return;
        setScene({
          networkVehicles: payload.vehicles,
          networkVehiclesFetchedAt: payload.fetchedAt,
        });
      })
      .catch(() => undefined);
    refreshPoll();
  }, [refreshPoll, setScene]);

  const data =
    routePayload ??
    (fromNetwork && fromNetwork.vehicles.length > 0 ? fromNetwork : null);
  const loading = !data && polling;

  return {
    data,
    loading,
    error: pollError,
    refresh,
  };
}