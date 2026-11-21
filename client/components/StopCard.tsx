import { useMemo, useState } from "preact/hooks";
import type { StopFavorite } from "@config/favorites";
import { fetchStopMonitoring } from "../lib/api";
import { isExpressRoute } from "../lib/format";
import type { StopMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { ArrivalRow } from "./ArrivalRow";
import { AlertList } from "./AlertList";

export function StopCard({ favorite }: { favorite: StopFavorite }) {
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const [showLocals, setShowLocals] = useState(false);

  const { loading, error, refresh } = usePolling(async () => {
    const payload = await fetchStopMonitoring(favorite.stopId);
    setData(payload);
  }, [favorite.stopId]);

  const lineRefs = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.arrivals.map((a) => a.routeShortName))];
  }, [data]);

  const arrivals = useMemo(() => {
    if (!data) return [];
    let list = data.arrivals;
    if (favorite.showLocalToggle && !showLocals) {
      list = list.filter((a) => isExpressRoute(a.routeShortName));
    }
    return list;
  }, [data, favorite.showLocalToggle, showLocals]);

  const emptyMessage = emptyState(data, arrivals, error);

  return (
    <section class="card">
      <div class="row-between">
        <div>
          <h2>{favorite.label}</h2>
          <p class="meta">{favorite.subtitle}</p>
        </div>
        <button type="button" class="toggle" onClick={refresh} disabled={loading}>
          Refresh
        </button>
      </div>

      {favorite.showLocalToggle ? (
        <button
          type="button"
          class="toggle"
          onClick={() => setShowLocals((v) => !v)}
        >
          {showLocals ? "Hide local buses" : "Show S61/S62/S66 locals"}
        </button>
      ) : null}

      {error && !data ? (
        <p class="empty">Could not reach MTA right now. Try again shortly.</p>
      ) : null}

      {emptyMessage ? (
        <p class="empty">{emptyMessage}</p>
      ) : (
        <ul class="arrival-list">
          {arrivals.map((a) => (
            <ArrivalRow key={`${a.lineRef}-${a.vehicleRef}-${a.expectedArrivalTime}`} arrival={a} />
          ))}
        </ul>
      )}

      {data ? (
        <AlertList alerts={data.alerts} lineFilter={lineRefs} />
      ) : null}

      {data ? (
        <p class="subtle footer-meta">
          Response {new Date(data.responseTimestamp).toLocaleString("en-US", { timeZone: "America/New_York" })}
        </p>
      ) : null}
    </section>
  );
}

function emptyState(
  data: StopMonitoringPayload | null,
  arrivals: StopMonitoringPayload["arrivals"],
  error: string | null,
): string | null {
  if (!data && !error) return null;
  if (!data) return null;
  if (arrivals.length === 0) {
    return "No buses scheduled right now for this stop.";
  }
  if (
    arrivals.every(
      (a) =>
        a.trackingState === "no_scheduled_service" ||
        a.trackingState === "cancelled",
    )
  ) {
    return "No buses scheduled right now for this stop.";
  }
  return null;
}