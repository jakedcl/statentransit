import { lazy, Suspense } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { useRoute } from "wouter";
import { fetchBusAlerts, fetchRouteLayout, fetchRouteVehicles } from "../lib/api";
import type { RouteLayoutPayload, ServiceAlert, VehicleMonitoringPayload } from "../lib/types";
import { isInRouteScope } from "@config/scope";
import { readUserLocation } from "../lib/user-location";
import { usePolling } from "../hooks/usePolling";
import { VehicleList } from "../components/VehicleList";
import { RouteStopsList } from "../components/RouteStopsList";
import { AlertChip } from "../components/AlertChip";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { RouteBadgeLink } from "../components/ui/RouteBadgeLink";
import { IconButton } from "../components/ui/IconButton";
import { StateBlock } from "../components/ui/StateBlock";
import { Button } from "../components/ui/Button";

const RouteMap = lazy(() => import("../components/RouteMap"));

type RouteView = "buses" | "stops" | "map";

export function RoutePage() {
  const [, params] = useRoute("/route/:id");
  const routeId = params?.id ?? "";
  const [data, setData] = useState<VehicleMonitoringPayload | null>(null);
  const [layout, setLayout] = useState<RouteLayoutPayload | null>(null);
  const [feedAlerts, setFeedAlerts] = useState<ServiceAlert[]>([]);
  const [view, setView] = useState<RouteView>("buses");
  const [routeMissing, setRouteMissing] = useState(false);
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

  useEffect(() => {
    setRouteMissing(false);
    void fetchRouteLayout(routeId)
      .then(setLayout)
      .catch((err: unknown) => {
        setLayout(null);
        // Only a route outside the SIM scope counts as "not found"; a real route with no layout yet is not.
        if (err instanceof Error && err.message === "API 404" && !isInRouteScope(routeId)) {
          setRouteMissing(true);
        }
      });
  }, [routeId]);

  useEffect(() => {
    document.title = `${routeId} · Staten Transit`;
    return () => {
      document.title = "Staten Transit";
    };
  }, [routeId]);

  const empty = !loading && !error && data && data.vehicles.length === 0;
  const liveCount = data?.vehicles.length ?? 0;
  const mergedAlerts = [...feedAlerts, ...(data?.alerts ?? [])];

  if (routeMissing) {
    return (
      <StateBlock
        message={`We couldn't find route ${routeId}.`}
        detail="This app tracks SIM express routes."
        action={
          <a href="/map" class="ui-btn ui-btn--secondary">
            See all routes on the map
          </a>
        }
      />
    );
  }

  return (
    <section class="detail-page route-page" aria-busy={loading}>
      <header class="detail-header">
        <IconButton
          label="Back"
          class="detail-back"
          onClick={() => {
            if (window.history.length > 1) window.history.back();
            else window.location.href = "/";
          }}
        >
          ←
        </IconButton>
        <div class="detail-header__main">
          <RouteBadgeLink route={routeId} />
          {liveCount > 0 ? (
            <p class="detail-meta detail-meta--live" aria-live="polite">
              <span class="detail-live-dot" aria-hidden="true" />
              <span>{liveCount} live</span>
            </p>
          ) : null}
        </div>
        <IconButton label="Refresh" onClick={refresh} disabled={loading}>
          {loading ? "…" : "↻"}
        </IconButton>
      </header>

      <div
        class="detail-tabs detail-tabs--segmented detail-tabs--triple"
        role="tablist"
        aria-label="Route view"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "buses"}
          class={`detail-tab ${view === "buses" ? "detail-tab--active" : ""}`}
          onClick={() => setView("buses")}
        >
          Buses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "stops"}
          class={`detail-tab ${view === "stops" ? "detail-tab--active" : ""}`}
          onClick={() => setView("stops")}
        >
          Stops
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

      {mergedAlerts.length ? (
        <AlertChip alerts={mergedAlerts} lineFilter={[routeId]} />
      ) : null}

      {error ? (
        <StateBlock
          message="Couldn't load this route."
          action={
            <Button variant="primary" onClick={refresh}>
              Retry
            </Button>
          }
        />
      ) : null}

      {empty && view === "buses" ? (
        <StateBlock message="No buses on this route right now." />
      ) : null}

      {view === "buses" && data && !error ? (
        <VehicleList vehicles={data.vehicles} routeId={routeId} />
      ) : null}

      {view === "stops" && layout ? (
        <RouteStopsList directions={layout.directions} />
      ) : null}

      {view === "stops" && !layout ? (
        <StateBlock message="Stop list isn't available for this route." />
      ) : null}

      {view === "map" ? (
        <ErrorBoundary mapChunk>
          <Suspense fallback={<p class="detail-meta">Loading map…</p>}>
            <RouteMap
              routeId={routeId}
              lineRef={data?.lineRef}
              vehicles={data?.vehicles ?? []}
              userLocation={userLocation}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </section>
  );
}