import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { Link, useRoute } from "wouter";
import { fetchBusAlerts, fetchRouteVehicles } from "../lib/api";
import type { ServiceAlert, VehicleMonitoringPayload } from "../lib/types";
import { readUserLocation } from "../lib/user-location";
import { usePolling } from "../hooks/usePolling";
import { VehicleList } from "../components/VehicleList";
import { AlertBanner } from "../components/AlertBanner";
import { RouteBullet } from "../components/RouteBullet";

const RouteMap = lazy(() => import("../components/RouteMap"));

type RouteView = "list" | "map";

export function RoutePage() {
  const [, params] = useRoute("/route/:id");
  const routeId = params?.id ?? "";
  const [data, setData] = useState<VehicleMonitoringPayload | null>(null);
  const [feedAlerts, setFeedAlerts] = useState<ServiceAlert[]>([]);
  const [view, setView] = useState<RouteView>("list");
  const userLocation = readUserLocation();

  const { loading, error, refresh } = usePolling(async () => {
    try {
      const payload = await fetchRouteVehicles(routeId);
      setData(payload);
    } catch {
      setData(null);
      throw new Error("Could not load route");
    }
  }, [routeId]);

  useEffect(() => {
    void fetchBusAlerts([routeId])
      .then((payload) => setFeedAlerts(payload.alerts))
      .catch(() => setFeedAlerts([]));
  }, [routeId]);

  const empty = !loading && !error && data && data.vehicles.length === 0;
  const liveCount = data?.vehicles.length ?? 0;
  const mergedAlerts = [...feedAlerts, ...(data?.alerts ?? [])];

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

      <div class="route-view-toggle" role="tablist" aria-label="Route view">
        <button
          type="button"
          role="tab"
          aria-selected={view === "list"}
          class={`route-view-tab ${view === "list" ? "route-view-tab--active" : ""}`}
          onClick={() => setView("list")}
        >
          Buses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "map"}
          class={`route-view-tab ${view === "map" ? "route-view-tab--active" : ""}`}
          onClick={() => setView("map")}
        >
          Map
        </button>
      </div>

      {view === "map" && data ? (
        <Suspense
          fallback={<p class="state-friendly state-slot">Loading map…</p>}
        >
          <RouteMap
            vehicles={data.vehicles}
            userLocation={userLocation}
            routeId={routeId}
          />
        </Suspense>
      ) : null}

      {view === "list" ? (
        <>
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
        </>
      ) : null}

      {mergedAlerts.length ? (
        <AlertBanner alerts={mergedAlerts} lineFilter={[routeId]} />
      ) : null}
    </section>
  );
}