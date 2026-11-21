import { useState } from "preact/hooks";
import { Link, useRoute } from "wouter";
import { fetchRouteVehicles } from "../lib/api";
import type { VehicleMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { VehicleList } from "../components/VehicleList";
import { AlertList } from "../components/AlertList";

export function RoutePage() {
  const [, params] = useRoute("/route/:id");
  const routeId = params?.id ?? "";
  const [data, setData] = useState<VehicleMonitoringPayload | null>(null);

  const { loading, error, refresh } = usePolling(async () => {
    try {
      const payload = await fetchRouteVehicles(routeId);
      setData(payload);
    } catch {
      setData(null);
      throw new Error("Could not load route");
    }
  }, [routeId]);

  const empty =
    !loading && !error && data && data.vehicles.length === 0;

  return (
    <section class="card">
      <div class="row-between">
        <h2>{routeId} live buses</h2>
        <button type="button" class="toggle" onClick={refresh}>
          Refresh
        </button>
      </div>
      <p class="subtle">
        <Link href="/">← Home</Link>
      </p>

      {error && !data ? (
        <p class="empty">
          Could not reach MTA right now. Express routes may also be off-peak — try
          again later.
        </p>
      ) : null}

      {empty ? (
        <p class="empty">No buses scheduled right now for {routeId}.</p>
      ) : (
        data && <VehicleList vehicles={data.vehicles} />
      )}

      {data ? <AlertList alerts={data.alerts} lineFilter={[routeId]} /> : null}
    </section>
  );
}