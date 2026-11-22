import { useState } from "preact/hooks";
import { Link, useRoute } from "wouter";
import { fetchRouteVehicles } from "../lib/api";
import type { VehicleMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { VehicleList } from "../components/VehicleList";
import { AlertBanner } from "../components/AlertBanner";
import { RouteBullet } from "../components/RouteBullet";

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

  const empty = !loading && !error && data && data.vehicles.length === 0;

  return (
    <section class="stop-card route-page">
      <header class="stop-card-header">
        <div class="route-page-hero">
          <RouteBullet route={routeId} large />
          <h2 class="stop-title">Live buses</h2>
        </div>
        <button type="button" class="btn-chunky btn-chunky--ghost" onClick={refresh}>
          ↻
        </button>
      </header>
      <p class="back-home">
        <Link href="/">← Home</Link>
      </p>

      {loading && !data ? <p class="state-friendly">Looking for buses…</p> : null}

      {error && !data ? (
        <p class="state-friendly">Couldn’t load {routeId}. Try again soon.</p>
      ) : null}

      {empty ? (
        <div class="state-empty">
          <p class="state-empty-title">No buses right now</p>
          <p class="state-empty-sub">
            {routeId} might be off-peak or not running today.
          </p>
        </div>
      ) : (
        data && <VehicleList vehicles={data.vehicles} routeId={routeId} />
      )}

      {data ? <AlertBanner alerts={data.alerts} lineFilter={[routeId]} /> : null}
    </section>
  );
}