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
  const liveCount = data?.vehicles.length ?? 0;

  return (
    <section class="route-page" aria-busy={loading}>
      <header class="route-page-header">
        <Link href="/" class="btn-back" aria-label="Back to home">
          ←
        </Link>
        <div class="route-page-header-main">
          <h1 class="sr-only">Route {routeId}</h1>
          <RouteBullet route={routeId} large />
          {liveCount > 0 ? (
            <p class="route-page-live" aria-live="polite">
              {liveCount} {liveCount === 1 ? "bus" : "buses"} live
            </p>
          ) : null}
        </div>
        <button
          type="button"
          class="btn-chunky btn-chunky--ghost btn-refresh"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh"
        >
          {loading ? "…" : "↻"}
        </button>
      </header>

      {loading && !data ? (
        <p class="state-friendly state-slot">Looking for buses…</p>
      ) : null}

      {error && !data ? (
        <p class="state-friendly state-slot">
          Couldn’t load {routeId}. Try again soon.
        </p>
      ) : null}

      {empty ? (
        <div class="state-empty state-slot">
          <p class="state-empty-title">No buses right now</p>
          <p class="state-empty-sub">
            {routeId} might be off-peak or not running today.
          </p>
        </div>
      ) : (
        data && <VehicleList vehicles={data.vehicles} routeId={routeId} />
      )}

      {data ? (
        <AlertBanner alerts={data.alerts} lineFilter={[routeId]} />
      ) : null}
    </section>
  );
}