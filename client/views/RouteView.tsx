import { useEffect, useState } from "preact/hooks";
import { useLocation, useRoute, useSearch } from "wouter";
import { isInRouteScope } from "@config/scope";
import { AlertChip } from "../components/AlertChip";
import { RouteStopsList } from "../components/RouteStopsList";
import { VehicleList } from "../components/VehicleList";
import { RouteBadge } from "../components/ui/RouteBadge";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { usePolling } from "../hooks/usePolling";
import { fetchBusAlerts, fetchRouteLayout, fetchRouteVehicles } from "../lib/api";
import type { RouteLayoutPayload, ServiceAlert, VehicleMonitoringPayload } from "../lib/types";
import { useSheetSnap } from "../shell/BottomSheet";

/**
 * Route in the sheet: live buses first, stops below. The shared map highlights the line
 * (and the `?bus=` vehicle) from the URL, so there is no map in here.
 */
export function RouteView() {
  const [, params] = useRoute("/route/:id");
  const routeId = decodeURIComponent(params?.id ?? "");
  const [path, navigate] = useLocation();
  const selectedBusId = new URLSearchParams(useSearch()).get("bus");
  const [data, setData] = useState<VehicleMonitoringPayload | null>(null);
  const [layout, setLayout] = useState<RouteLayoutPayload | null>(null);
  const [feedAlerts, setFeedAlerts] = useState<ServiceAlert[]>([]);
  const [routeMissing, setRouteMissing] = useState(false);

  useSheetSnap("half");

  const { loading, error, refresh } = usePolling(async () => {
    try {
      setData(await fetchRouteVehicles(routeId));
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
    setLayout(null);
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

  const liveCount = data?.vehicles.length ?? 0;
  const empty = !loading && !error && data && liveCount === 0;
  const mergedAlerts = [...feedAlerts, ...(data?.alerts ?? [])];

  if (routeMissing) {
    return (
      <StateBlock
        message={`We couldn't find route ${routeId}.`}
        detail="This app tracks SIM express routes."
        action={
          <a href="/" class="ui-btn ui-btn--secondary">
            See all routes on the map
          </a>
        }
      />
    );
  }

  return (
    <section class="detail-page route-view" aria-busy={loading}>
      <header class="detail-header">
        <div class="detail-header__main">
          <h1 class="detail-title detail-title--badge" aria-label={`Route ${routeId}`}>
            <RouteBadge route={routeId} />
          </h1>
          {liveCount > 0 ? (
            <p class="detail-meta detail-meta--live" aria-live="polite">
              <span class="detail-live-dot" aria-hidden="true" />
              <span>{liveCount} live</span>
            </p>
          ) : null}
        </div>
        <button
          type="button"
          class="icon-btn"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh"
          title="Refresh"
        >
          {loading ? "…" : "↻"}
        </button>
      </header>

      {mergedAlerts.length ? <AlertChip alerts={mergedAlerts} lineFilter={[routeId]} /> : null}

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

      {empty ? <StateBlock message="No buses on this route right now." /> : null}

      {data && !error && liveCount > 0 ? (
        <section class="route-view__section" aria-label="Buses">
          <h2 class="route-view__heading">Buses</h2>
          <VehicleList
            vehicles={data.vehicles}
            routeId={routeId}
            selectedBusId={selectedBusId}
            onSelect={(ref) =>
              navigate(`${path}?bus=${encodeURIComponent(ref)}`, { replace: true })
            }
          />
        </section>
      ) : null}

      <section class="route-view__section" aria-label="Stops">
        <h2 class="route-view__heading">Stops</h2>
        {layout ? (
          <RouteStopsList directions={layout.directions} />
        ) : (
          <p class="detail-meta">Stop list isn't available for this route.</p>
        )}
      </section>
    </section>
  );
}
