import { useEffect, useMemo, useState } from "preact/hooks";
import type { CommuteDirection, StopFavorite } from "@config/favorites";
import { fetchRoutesStatus, fetchStopMonitoring } from "../lib/api";
import { formatNyTime, isExpressRoute } from "../lib/format";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { StopArrival, StopMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import {
  nearestStopIdFromWalk,
  walkMinutesForStop,
} from "../lib/user-location";
import { AlertBanner } from "./AlertBanner";
import { RouteAtStop } from "./RouteAtStop";
import { RouteUntrackedAtStop } from "./RouteUntrackedAtStop";
import type { RouteStatusItem } from "../lib/types";

export function StopCard({
  favorite,
  direction,
  highlightRoute,
  embedded,
}: {
  favorite: StopFavorite;
  direction?: CommuteDirection;
  highlightRoute?: string;
  embedded?: boolean;
}) {
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const [routeStatus, setRouteStatus] = useState<
    Record<string, RouteStatusItem>
  >({});
  const [showLocals, setShowLocals] = useState(false);

  useEffect(() => {
    void fetchRoutesStatus(direction)
      .then((status) => {
        const map: Record<string, RouteStatusItem> = {};
        for (const r of status.routes) map[r.shortName] = r;
        setRouteStatus(map);
      })
      .catch(() => undefined);
  }, [direction]);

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
    if (highlightRoute) {
      list = list.filter((a) => a.routeShortName === highlightRoute);
    }
    return list;
  }, [data, favorite.showLocalToggle, showLocals, highlightRoute]);

  const byRoute = useMemo(
    () => groupByRoute(arrivals, highlightRoute),
    [arrivals, highlightRoute],
  );

  const untrackedRunning = useMemo(() => {
    const routes = highlightRoute
      ? [highlightRoute]
      : (favorite.expressRoutes ?? []);
    if (!routes.length) return [];
    const present = new Set(arrivals.map((a) => a.routeShortName));
    return routes.filter((route) => {
      if (present.has(route)) return false;
      return routeStatus[route]?.running === true;
    });
  }, [arrivals, favorite.expressRoutes, routeStatus, highlightRoute]);

  const emptyMessage = emptyState(data, arrivals, untrackedRunning, error);
  const nextScheduled = nextAimedTime(arrivals);

  const displayLabel = titleCaseMtaLabel(favorite.label);
  const nearestStopId = nearestStopIdFromWalk();
  const walkMinutes = embedded
    ? walkMinutesForStop(favorite.stopId)
    : nearestStopId === favorite.stopId
      ? walkMinutesForStop(favorite.stopId)
      : null;

  return (
    <section
      class={`stop-card ${embedded ? "stop-card--embedded" : ""}`}
      aria-busy={loading}
    >
      {embedded ? (
        <div class="stop-card-embedded-bar">
          {highlightRoute ? (
            <p class="stop-sub stop-sub--compact">
              Watching <strong>{highlightRoute}</strong>
            </p>
          ) : (
            <p class="stop-sub stop-sub--compact">{favorite.subtitle}</p>
          )}
          <button
            type="button"
            class="btn-chunky btn-chunky--ghost"
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh"
          >
            {loading ? "…" : "↻"}
          </button>
        </div>
      ) : (
        <header class="stop-card-header">
          <div>
            <h2 class="stop-title">{displayLabel}</h2>
            <p class="stop-sub">{favorite.subtitle}</p>
          </div>
          <button
            type="button"
            class="btn-chunky btn-chunky--ghost"
            onClick={refresh}
            disabled={loading}
          >
            {loading ? "…" : "↻"}
          </button>
        </header>
      )}

      {favorite.showLocalToggle ? (
        <button
          type="button"
          class="btn-chunky btn-chunky--soft"
          onClick={() => setShowLocals((v) => !v)}
        >
          {showLocals ? "Hide local buses" : "Show S61 / S62 / S66"}
        </button>
      ) : null}

      {loading && !data ? (
        <p class="state-friendly">Looking for buses…</p>
      ) : null}

      {error && !data ? (
        <p class="state-friendly">
          Hmm, MTA didn’t answer. Pull to refresh in a moment.
        </p>
      ) : null}

      {emptyMessage ? (
        <div class="state-empty">
          <p class="state-empty-title">No buses right now</p>
          <p class="state-empty-sub">{emptyMessage}</p>
          {nextScheduled ? (
            <p class="state-empty-next">
              Next scheduled around <strong>{formatNyTime(nextScheduled)}</strong>
            </p>
          ) : null}
        </div>
      ) : (
        <div class="stop-routes">
          {untrackedRunning.map((route) => (
            <RouteUntrackedAtStop key={`untracked-${route}`} route={route} />
          ))}
          {byRoute.map(([route, list]) => (
            <RouteAtStop
              key={route}
              route={route}
              arrivals={list}
              walkMinutes={walkMinutes}
            />
          ))}
        </div>
      )}

      {data ? (
        <AlertBanner alerts={data.alerts} lineFilter={lineRefs} />
      ) : null}
    </section>
  );
}

function groupByRoute(
  arrivals: StopArrival[],
  primaryRoute?: string,
): Array<[string, StopArrival[]]> {
  const map = new Map<string, StopArrival[]>();
  for (const a of arrivals) {
    const list = map.get(a.routeShortName) ?? [];
    list.push(a);
    map.set(a.routeShortName, list);
  }
  const entries = [...map.entries()];
  if (primaryRoute) {
    entries.sort((a, b) => {
      if (a[0] === primaryRoute) return -1;
      if (b[0] === primaryRoute) return 1;
      return 0;
    });
  }
  return entries;
}

function nextAimedTime(arrivals: StopArrival[]): string | null {
  let best: string | null = null;
  let bestMs = Infinity;
  for (const a of arrivals) {
    if (!a.aimedArrivalTime) continue;
    const ms = new Date(a.aimedArrivalTime).getTime();
    if (ms < bestMs) {
      bestMs = ms;
      best = a.aimedArrivalTime;
    }
  }
  return best;
}

function emptyState(
  data: StopMonitoringPayload | null,
  arrivals: StopArrival[],
  untrackedRunning: string[],
  error: string | null,
): string | null {
  if (!data && !error) return null;
  if (!data) return null;
  if (arrivals.length === 0 && untrackedRunning.length > 0) return null;
  if (arrivals.length === 0) {
    return "Express buses may be off-peak or not running on this day.";
  }
  if (
    arrivals.every(
      (a) =>
        a.trackingState === "no_scheduled_service" ||
        a.trackingState === "cancelled",
    )
  ) {
    return "Nothing is being tracked for this stop at the moment.";
  }
  return null;
}