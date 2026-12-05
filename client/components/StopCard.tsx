import { useEffect, useMemo, useState } from "preact/hooks";
import type { CommuteDirection, StopFavorite } from "@config/favorites";
import { fetchRoutesStatus, fetchStopMonitoring, fetchStopsMonitoring } from "../lib/api";
import { isInRouteScope } from "@config/scope";
import { formatNextBusAt, formatNyTime } from "../lib/format";
import {
  mergeCurbMonitoring,
  NEARBY_SERVICE_SOON_MINUTES,
  stopHasServiceWithinMinutes,
  stopNextServiceIso,
} from "../lib/nearby-stop-service";
import { commuteDirectionLabel } from "@config/arrivals";
import { formatCurbIncludesLine } from "../lib/curb-label";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { NearbySimStop, StopArrival, StopMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { walkMinutesForStop } from "../lib/user-location";
import { AlertBanner } from "./AlertBanner";
import { AlertChip } from "./AlertChip";
import { RouteArrivalGroup } from "./RouteArrivalGroup";
import { RouteAtStop } from "./RouteAtStop";
import { RouteUntrackedAtStop } from "./RouteUntrackedAtStop";
import { stopPageHref } from "./ui/RouteBadge";
import type { RouteStatusItem } from "../lib/types";

/** Next buses shown per line on a nearby card; every line at the stop gets a row. */
const MAX_ARRIVALS_PER_ROUTE = 2;
/** Beyond the 0.5 mi Arrivals range, show the distance as well as the walk time. */
const FAR_STOP_METERS = 0.5 * 1609.344;

type NearbyMonitoring = {
  data: StopMonitoringPayload | null;
  loading: boolean;
  error: boolean;
  refresh: () => void;
  /** Set while offline: rows show "As of" instead of implying live data. */
  asOf?: string | null;
};

export function StopCard({
  favorite,
  nearby,
  nearbyMonitoring,
  direction,
  highlightRoute,
  embedded,
  memberStops,
}: {
  favorite?: StopFavorite;
  nearby?: NearbySimStop;
  nearbyMonitoring?: NearbyMonitoring;
  direction?: CommuteDirection;
  highlightRoute?: string;
  embedded?: boolean;
  memberStops?: Array<{ stopId: string; name: string }>;
}) {
  if (nearby) {
    return nearbyMonitoring ? (
      <NearbyStopCard stop={nearby} highlightRoute={highlightRoute} {...nearbyMonitoring} />
    ) : (
      <PollingNearbyStopCard stop={nearby} highlightRoute={highlightRoute} />
    );
  }
  if (!favorite) return null;
  return (
    <FavoriteStopCard
      favorite={favorite}
      direction={direction}
      highlightRoute={highlightRoute}
      embedded={embedded}
      memberStops={memberStops}
    />
  );
}

function PollingNearbyStopCard({
  stop,
  highlightRoute,
}: {
  stop: NearbySimStop;
  highlightRoute?: string;
}) {
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const { loading, error, refresh } = usePolling(async () => {
    const ids = [stop.stopId, ...(stop.mergedStopIds ?? [])];
    const batch = await fetchStopsMonitoring(ids);
    setData(mergeCurbMonitoring(stop, batch));
  }, [stop.stopId, (stop.mergedStopIds ?? []).join(",")]);
  return (
    <NearbyStopCard stop={stop} highlightRoute={highlightRoute} data={data}
      loading={loading} error={Boolean(error)} refresh={refresh} />
  );
}

function NearbyStopCard({
  stop,
  highlightRoute,
  data,
  loading,
  error,
  refresh,
  asOf,
}: { stop: NearbySimStop; highlightRoute?: string } & NearbyMonitoring) {
  const arrivals = useMemo(() => {
    if (!data) return [];
    let list = data.arrivals.filter((a) => isInRouteScope(a.routeShortName));
    if (highlightRoute) {
      list = list.filter((a) => a.routeShortName === highlightRoute);
    }
    const perRoute = new Map<string, number>();
    return list.filter((a) => {
      const n = perRoute.get(a.routeShortName) ?? 0;
      perRoute.set(a.routeShortName, n + 1);
      return n < MAX_ARRIVALS_PER_ROUTE;
    });
  }, [data, highlightRoute]);

  const byRoute = useMemo(
    () => groupByRoute(arrivals, highlightRoute),
    [arrivals, highlightRoute],
  );

  const lineRefs = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.arrivals.map((a) => a.routeShortName))];
  }, [data]);

  const displayName = titleCaseMtaLabel(stop.name);
  const includesLine = formatCurbIncludesLine(stop.memberStops, stop.name);
  const walkMinutes = stop.walkMinutes ?? walkMinutesForStop(stop.stopId);
  const hasSoonService =
    data != null &&
    stopHasServiceWithinMinutes(data, NEARBY_SERVICE_SOON_MINUTES, undefined, highlightRoute);
  const deferred = Boolean(data && !loading && !hasSoonService);
  const nextBusIso = deferred
    ? stopNextServiceIso(data, highlightRoute)
    : null;
  const nextBusLine = nextBusIso ? formatNextBusAt(nextBusIso) : null;

  return (
    <section
      class={`stop-card stop-card--arrivals${deferred ? " stop-card--deferred" : ""}`}
      aria-busy={loading}
    >
      <a
        class="stop-card__overlay"
        href={stopPageHref(stop.stopId)}
        aria-label={`${displayName}, ${stop.directionLabel}`}
      />
      <header class="stop-card__head">
        <div class="stop-card__titles">
          <h2 class="stop-card__title">
            <a href={`/stop/${stop.stopId}`} class="stop-card__title-link">
              {displayName}
            </a>
          </h2>
          {includesLine ? (
            <p class="stop-card__includes">{includesLine}</p>
          ) : null}
          <p class="stop-card__meta">
            {stop.directionLabel}
            {walkMinutes != null ? (
              <>
                {" "}
                {stop.distanceMeters > FAR_STOP_METERS
                  ? `· ${(stop.distanceMeters / 1609.344).toFixed(1)} mi `
                  : ""}
                · {walkMinutes} min walk
              </>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          class="icon-btn stop-card__refresh"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh arrivals"
        >
          {loading ? "…" : "↻"}
        </button>
      </header>

      {loading && !data ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
          <li />
        </ul>
      ) : null}

      {error && !data ? (
        <p class="state-block__msg">Couldn’t load arrivals. Try again shortly.</p>
      ) : null}

      {data && arrivals.length === 0 && !loading ? (
        nextBusLine ? (
          <p class="stop-card__next-bus">{nextBusLine}</p>
        ) : (
          <p class="state-block__msg">No SIM buses right now.</p>
        )
      ) : null}

      {deferred && arrivals.length > 0 && nextBusLine ? (
        <p class="stop-card__next-bus">{nextBusLine}</p>
      ) : null}

      {byRoute.length > 0 ? (
        <div class="stop-card__rows stop-route-groups">
          {byRoute.map(([route, list], groupIndex) => (
            <RouteArrivalGroup
              key={route}
              route={route}
              arrivals={list}
              variant="compact"
              asOf={groupIndex === 0 ? asOf : null}
            />
          ))}
        </div>
      ) : null}

      {data ? (
        <AlertChip alerts={data.alerts} lineFilter={lineRefs} />
      ) : null}
    </section>
  );
}

function FavoriteStopCard({
  favorite,
  direction,
  highlightRoute,
  embedded,
  memberStops,
}: {
  favorite: StopFavorite;
  direction?: CommuteDirection;
  highlightRoute?: string;
  embedded?: boolean;
  memberStops?: Array<{ stopId: string; name: string }>;
}) {
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const [routeStatus, setRouteStatus] = useState<
    Record<string, RouteStatusItem>
  >({});
  useEffect(() => {
    void fetchRoutesStatus(direction)
      .then((status) => {
        const map: Record<string, RouteStatusItem> = {};
        for (const r of status.routes) map[r.shortName] = r;
        setRouteStatus(map);
      })
      .catch(() => undefined);
  }, [direction]);

  const memberIds = (memberStops ?? [])
    .map((m) => m.stopId)
    .filter((id) => id !== favorite.stopId);
  const { loading, error, refresh } = usePolling(async () => {
    if (!memberIds.length) {
      setData(await fetchStopMonitoring(favorite.stopId));
      return;
    }
    const batch = await fetchStopsMonitoring([favorite.stopId, ...memberIds]);
    setData(
      mergeCurbMonitoring(
        { stopId: favorite.stopId, mergedStopIds: memberIds },
        batch,
      ),
    );
  }, [favorite.stopId, memberIds.join(",")]);

  const lineRefs = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.arrivals.map((a) => a.routeShortName))];
  }, [data]);

  const arrivals = useMemo(() => {
    if (!data) return [];
    let list = data.arrivals.filter((a) => isInRouteScope(a.routeShortName));
    if (highlightRoute) {
      list = list.filter((a) => a.routeShortName === highlightRoute);
    }
    return list;
  }, [data, highlightRoute]);

  const byRoute = useMemo(
    () => groupByRoute(arrivals, highlightRoute),
    [arrivals, highlightRoute],
  );

  const untrackedRunning = useMemo(() => {
    const routes = (highlightRoute ? [highlightRoute] : favorite.expressRoutes ?? [])
      .filter(isInRouteScope);
    if (!routes.length) return [];
    const present = new Set(arrivals.map((a) => a.routeShortName));
    return routes.filter((route) => {
      if (present.has(route)) return false;
      return routeStatus[route]?.running === true;
    });
  }, [arrivals, favorite.expressRoutes, routeStatus, highlightRoute]);

  const genericEmpty = emptyState(data, arrivals, untrackedRunning, error);
  const emptyMessage = embedded
    ? data &&
        !error &&
        arrivals.length === 0 &&
        untrackedRunning.length === 0
      ? "No SIM buses right now."
      : null
    : genericEmpty;
  const nextScheduled = nextAimedTime(arrivals);

  const displayLabel = titleCaseMtaLabel(favorite.label);
  const includesLine = formatCurbIncludesLine(memberStops, favorite.label);
  const walkMinutes = walkMinutesForStop(favorite.stopId);

  const hideCard =
    !loading &&
    !error &&
    data &&
    arrivals.length === 0 &&
    untrackedRunning.length === 0;
  if (hideCard && !embedded) return null;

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
          ) : direction ? (
            <p class="stop-sub stop-sub--compact">
              {commuteDirectionLabel(direction)}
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
            {includesLine ? (
              <p class="stop-card__includes">{includesLine}</p>
            ) : null}
            <p class="stop-sub">{favorite.subtitle}</p>
            {walkMinutes != null ? (
              <p class="stop-walk-hint">{walkMinutes} min walk</p>
            ) : null}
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

      {loading && !data ? (
        <p class="state-friendly">Looking for buses…</p>
      ) : null}

      {error && !data ? (
        <p class="state-friendly">
          Hmm, MTA didn’t answer. Pull to refresh in a moment.
        </p>
      ) : null}

      {emptyMessage ? (
        embedded ? (
          <p class="state-block__msg">{emptyMessage}</p>
        ) : (
          <div class="state-empty">
            <p class="state-empty-title">No buses right now</p>
            <p class="state-empty-sub">{emptyMessage}</p>
            {nextScheduled ? (
              <p class="state-empty-next">
                Next scheduled around <strong>{formatNyTime(nextScheduled)}</strong>
              </p>
            ) : null}
          </div>
        )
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