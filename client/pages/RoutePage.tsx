import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { Link, useRoute } from "wouter";
import { fetchBusAlerts, fetchRouteVehicles } from "../lib/api";
import type { ServiceAlert, VehicleMonitoringPayload } from "../lib/types";
import { readUserLocation } from "../lib/user-location";
import { usePolling } from "../hooks/usePolling";
import { VehicleList } from "../components/VehicleList";
import { AlertBanner } from "../components/AlertBanner";
import { RouteBadge } from "../components/ui/RouteBadge";
import { IconButton } from "../components/ui/IconButton";
import { StateBlock } from "../components/ui/StateBlock";
import { Button } from "../components/ui/Button";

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
    <section class="detail-page route-page" aria-busy={loading}>
      <header class="detail-header">
        <Link href="/" class="detail-back" aria-label="Back to arrivals">
          ←
        </Link>
        <div class="detail-header__main">
          <RouteBadge route={routeId} />
          {liveCount > 0 ? (
            <p class="detail-meta" aria-live="polite">
              {liveCount} live
            </p>
          ) : null}
        </div>
        <IconButton label="Refresh" onClick={refresh} disabled={loading}>
          {loading ? "…" : "↻"}
        </IconButton>
      </header>

      <div class="detail-tabs" role="tablist" aria-label="Route view">
        <button
          type="button"
          role="tab"
          aria-selected={view === "list"}
          class={`detail-tab ${view === "list" ? "detail-tab--active" : ""}`}
          onClick={() => setView("list")}
        >
          Buses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "map"}
          class={`detail-tab ${view === "map" ? "detail-tab--active" : ""}`}
          onClick={() => setView("map")}
        >
          Map
        </button>
      </div>

      {mergedAlerts.length ? <AlertBanner alerts={mergedAlerts} /> : null}

      {error ? (
        <StateBlock
          message="Couldn't load arrivals."
          action={
            <Button variant="primary" onClick={refresh}>
              Retry
            </Button>
          }
        />
      ) : null}

      {empty ? (
        <StateBlock
          message="No buses on this route right now."
          action={
            <Button variant="secondary" onClick={refresh}>
              Refresh
            </Button>
          }
        />
      ) : null}

      {view === "list" && data && !error ? (
        <VehicleList vehicles={data.vehicles} routeId={routeId} />
      ) : null}

      {view === "map" ? (
        <Suspense fallback={<p class="detail-meta">Loading map…</p>}>
          <RouteMap
            routeId={routeId}
            vehicles={data?.vehicles ?? []}
            userLocation={userLocation}
          />
        </Suspense>
      ) : null}
    </section>
  );
}