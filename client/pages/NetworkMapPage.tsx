import { lazy, Suspense, useEffect, useMemo, useState } from "preact/compat";
import { NETWORK_VEHICLES_POLL_MS } from "@config/network-map";
import { fetchNetworkMap, fetchNetworkVehicles } from "../lib/api";
import type { CompactNetworkVehicle, NetworkMapData } from "../lib/types";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { NetworkMapLegend } from "../components/NetworkMapLegend";
import { StopMapSheet } from "../components/StopMapSheet";

const NetworkMap = lazy(() => import("../components/NetworkMap"));

function secondsAgo(ts: number | null): string | null {
  if (ts == null) return null;
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  return `${s}s ago`;
}

export function NetworkMapPage() {
  const [mapData, setMapData] = useState<NetworkMapData | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<CompactNetworkVehicle[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [soloRoute, setSoloRoute] = useState<string | null>(null);
  const [selectedStop, setSelectedStop] = useState<{ id: string; name: string } | null>(
    null,
  );

  useEffect(() => {
    void fetchNetworkMap()
      .then(setMapData)
      .catch(() => setMapError("Couldn’t load route shapes. Try again in a moment."));
  }, []);

  const {
    loading: vehiclesLoading,
    error: vehiclesError,
    lastUpdated,
    refresh,
  } = useVisiblePolling(async () => {
    const payload = await fetchNetworkVehicles();
    setVehicles(payload.vehicles);
  }, NETWORK_VEHICLES_POLL_MS);

  const routes = useMemo(() => {
    if (mapData) return Object.keys(mapData.routes).sort();
    return [];
  }, [mapData]);

  const toggleRoute = (route: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(route)) next.delete(route);
      else next.add(route);
      return next;
    });
  };

  const updatedLabel = secondsAgo(lastUpdated);

  return (
    <section class="network-map-page" aria-label="SIM network map">
      <header class="network-map-status">
        <p class="network-map-status-title">Network map</p>
        <p class="network-map-status-meta">
          {vehiclesLoading && !lastUpdated
            ? "Loading buses…"
            : vehiclesError
              ? "Live bus feed unavailable"
              : updatedLabel
                ? `Updated ${updatedLabel}`
                : "Waiting for buses…"}
        </p>
        {vehiclesError ? (
          <button type="button" class="btn-text" onClick={refresh}>
            Retry
          </button>
        ) : null}
      </header>

      <NetworkMapLegend
        routes={routes}
        hidden={hidden}
        soloRoute={soloRoute}
        onToggle={toggleRoute}
        onSolo={(route) => {
          setSoloRoute(route);
          setHidden(new Set());
        }}
        onClearSolo={() => setSoloRoute(null)}
        onShowAll={() => {
          setHidden(new Set());
          setSoloRoute(null);
        }}
        onHideAll={() => setHidden(new Set(routes))}
      />

      {mapError ? (
        <p class="state-friendly network-map-error">{mapError}</p>
      ) : mapData ? (
        <Suspense fallback={<p class="state-friendly">Loading map…</p>}>
          <NetworkMap
            data={mapData}
            vehicles={vehicles}
            hidden={hidden}
            soloRoute={soloRoute}
            onStopPick={setSelectedStop}
          />
        </Suspense>
      ) : (
        <p class="state-friendly">Loading route shapes…</p>
      )}

      {vehiclesError && !vehicles.length ? (
        <p class="network-map-feed-hint">
          Route lines still show from schedule data; bus positions need the live feed.
        </p>
      ) : null}

      {selectedStop ? (
        <StopMapSheet
          stopId={selectedStop.id}
          stopName={selectedStop.name}
          onClose={() => setSelectedStop(null)}
        />
      ) : null}
    </section>
  );
}