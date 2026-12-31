import { useCallback, useMemo, useRef, useState } from "preact/hooks";
import { fetchNetworkVehicles, fetchRouteVehicles } from "../lib/api";
import { routeVehiclesFromNetworkFeed } from "../lib/route-vehicle-compact";
import type { VehicleMonitoringPayload } from "../lib/types";
import { ApiError } from "../lib/api-errors";
import { useScene } from "../shell/scene";
import { usePolling } from "./usePolling";

/**
 * Route sheet data: poll `/api/routes/:id/vehicles` (one upstream call, fast cache hit).
 * The network bundle enriches refresh but is not required for the card or map on route pages.
 */
export function useRouteVehicles(routeId: string, idleBackoff = true): {
  data: VehicleMonitoringPayload | null;
  loading: boolean;
  error: boolean;
  refresh: () => void;
  mapOnly: boolean;
} {
  const { networkVehicles, networkVehiclesFetchedAt, setScene } = useScene();
  const activeRoute = useRef(routeId);
  activeRoute.current = routeId;
  const [result, setResult] = useState<{
    route: string;
    payload: VehicleMonitoringPayload | null;
    failed: boolean;
  } | null>(null);
  const current = result?.route === routeId ? result : null;

  const fromNetwork = useMemo(
    () => routeVehiclesFromNetworkFeed(routeId, networkVehicles, networkVehiclesFetchedAt),
    [routeId, networkVehicles, networkVehiclesFetchedAt],
  );

  const { loading: polling, refresh: refreshPoll } = usePolling(
    async () => {
      try {
        const payload = await fetchRouteVehicles(routeId);
        if (activeRoute.current !== routeId) return;
        if (payload.feedStatus === "operator_failed") throw new Error("Route feed unavailable");
        setResult({ route: routeId, payload, failed: false });
      } catch (error) {
        if (activeRoute.current !== routeId) return;
        // Keep the last known stop placements through a failed refresh.
        setResult(previous => ({
          route: routeId,
          payload: previous?.route === routeId ? previous.payload : null,
          failed: true,
        }));
        // Honor server backoff. Other failures can be retried by tapping Refresh.
        if (error instanceof ApiError && error.serviceBusy) throw error;
      }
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
    current?.payload ??
    (fromNetwork && fromNetwork.vehicles.length > 0 ? fromNetwork : null);
  const loading = !data && polling;

  return {
    data,
    loading,
    mapOnly: !current?.payload && !!data,
    error: current?.failed ?? false,
    refresh,
  };
}