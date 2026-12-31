import { ScheduleClock } from "../lib/schedule-clock";
import { useContext, useEffect, useMemo, useState } from "preact/hooks";
import type { CommuteDirection, StopFavorite } from "@config/favorites";
import { fetchRoutesStatus, fetchStopMonitoring } from "../lib/api";
import { isInRouteScope } from "@config/scope";
import { formatNextBusAt, formatScheduledAt } from "../lib/format";
import {
  SERVICE_WINDOW_MINUTES,
  stopHasServiceWithinMinutes,
  stopNextServiceIso,
} from "../lib/nearby-stop-service";
import { commuteDirectionLabel } from "@config/arrivals";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import type { NearbySimStop, StopArrival, StopMonitoringPayload } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { formatDistanceImperial } from "@config/distance-format";
import {
  walkDistanceMetersForStop,
  walkMinutesForStop,
} from "../lib/user-location";
import { AlertBanner } from "./AlertBanner";
import { AlertChip } from "./AlertChip";
import { RouteArrivalGroup } from "./RouteArrivalGroup";
import { RouteAtStop } from "./RouteAtStop";
import { RouteUntrackedAtStop } from "./RouteUntrackedAtStop";
import { scopedStopArrivals } from "../lib/stop-card-arrivals";
import { normalizeTripId } from "@config/arrival-identity";
import { stopPageHref } from "../lib/route-hrefs";
import type { RouteStatusItem } from "../lib/types";
import type { TravelDirectionFilter } from "@config/travel-direction-filter";
import { StopAlsoRoutes } from "./StopAlsoRoutes";
import { sortRoutesFavoritesFirst, useRouteFavorites } from "../lib/favorites";

type NearbyMonitoring = {
  data: StopMonitoringPayload | null;
  loading: boolean;
  error: boolean;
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
  detail,
  service,
  travelDirectionFilter = "all",
  dropOff = false,
  laterArrivals,
}: {
  favorite?: StopFavorite;
  nearby?: NearbySimStop;
  nearbyMonitoring?: NearbyMonitoring;
  direction?: CommuteDirection;
  highlightRoute?: string;
  embedded?: boolean;
  /** Stop view: the view header already names the stop, so the card drops its own title row and link. */
  detail?: boolean;
  service?: StopRouteServiceSource;
  travelDirectionFilter?: TravelDirectionFilter;
  dropOff?: boolean;
  /** Scheduled rows past the usual per-route cap, already filtered by the stop page. */
  laterArrivals?: StopArrival[];
}) {
  if (nearby) {
    return nearbyMonitoring ? (
      <NearbyStopCard
        stop={nearby}
        highlightRoute={highlightRoute}
        detail={detail}
        service={service}
        travelDirectionFilter={travelDirectionFilter}
        dropOff={dropOff}
        laterArrivals={laterArrivals}
        {...nearbyMonitoring}
      />
    ) : (
      <PollingNearbyStopCard
        stop={nearby}
        highlightRoute={highlightRoute}
        service={service}
        travelDirectionFilter={travelDirectionFilter}
        dropOff={dropOff}
      />
    );
  }
  if (!favorite) return null;
  return (
    <FavoriteStopCard
      favorite={favorite}
      direction={direction}
      highlightRoute={highlightRoute}
      embedded={embedded}
    />
  );
}

function PollingNearbyStopCard({
  stop,
  highlightRoute,
  service,
  travelDirectionFilter,
  dropOff,
}: {
  stop: NearbySimStop;
  highlightRoute?: string;
  service?: StopRouteServiceSource;
  travelDirectionFilter?: TravelDirectionFilter;
  dropOff?: boolean;
}) {
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const { loading, error } = usePolling(async () => {
    setData(await fetchStopMonitoring(stop.stopId));
  }, [stop.stopId]);
  return (
    <NearbyStopCard
      stop={stop}
      highlightRoute={highlightRoute}
      service={service}
      travelDirectionFilter={travelDirectionFilter}
      dropOff={dropOff}
      data={data}
      loading={loading}
      error={Boolean(error)}
    />
  );
}

function NearbyStopCard({
  stop,
  highlightRoute,
  service,
  travelDirectionFilter = "all",
  dropOff = false,
  laterArrivals,
  data,
  loading,
  error,
  asOf,
  detail,
}: {
  stop: NearbySimStop;
  highlightRoute?: string;
  detail?: boolean;
  service?: StopRouteServiceSource;
  travelDirectionFilter?: TravelDirectionFilter;
  dropOff?: boolean;
  laterArrivals?: StopArrival[];
} & NearbyMonitoring) {
  const { favoriteSet } = useRouteFavorites();
  const arrivals = useMemo(() => {
    const shown = scopedStopArrivals(
      data,
      highlightRoute,
      { stopId: stop.stopId, ...service },
      dropOff ? travelDirectionFilter : undefined,
    );
    if (!laterArrivals?.length) return shown;
    const seen = new Set(
      shown.map((arrival) => normalizeTripId(arrival.tripId)).filter((id): id is string => Boolean(id)),
    );
    const extra = laterArrivals.filter((arrival) => {
      const id = normalizeTripId(arrival.tripId);
      if (id && seen.has(id)) return false;
      if (id) seen.add(id);
      return true;
    });
    return extra.length ? [...shown, ...extra] : shown;
  }, [data, highlightRoute, stop.stopId, service, dropOff, travelDirectionFilter, laterArrivals]);

  const byRoute = useMemo(
    () => groupByRoute(arrivals, highlightRoute, favoriteSet),
    [arrivals, highlightRoute, favoriteSet],
  );

  const presentRoutes = useMemo(
    () => new Set(arrivals.map((a) => a.routeShortName)),
    [arrivals],
  );

  const lineRefs = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.arrivals.map((a) => a.routeShortName))];
  }, [data]);

  const displayName = titleCaseMtaLabel(stop.name);
  const distanceMeters =
    stop.distanceMeters > 0
      ? stop.distanceMeters
      : walkDistanceMetersForStop(stop.stopId);
  const now = useContext(ScheduleClock);
  // A drop-off can also be a boarding stop the other way; those buses don't count here.
  const serviceData = data && dropOff ? { ...data, arrivals } : data;
  const hasSoonService =
    serviceData != null &&
    stopHasServiceWithinMinutes(serviceData, SERVICE_WINDOW_MINUTES, now, highlightRoute);
  const deferred = Boolean(data && !loading && !hasSoonService);
  const nextBusIso = deferred
    ? stopNextServiceIso(serviceData, highlightRoute, now)
    : null;
  const nextBusLine = nextBusIso ? formatNextBusAt(nextBusIso, now) : null;

  return (
    <section
      class={`stop-card stop-card--arrivals${deferred ? " stop-card--deferred" : ""}${detail ? " stop-card--detail" : ""}${asOf ? " stop-card--stale" : ""}`}
      aria-busy={loading}
    >
      {detail ? null : (
        <a
          class="stop-card__overlay"
          href={stopPageHref(stop.stopId)}
          aria-label={`${displayName}, ${stop.directionLabel}`}
        />
      )}
      {detail ? null : (
      <header class="stop-card__head">
        <div class="stop-card__titles">
          <h2 class="stop-card__title">
            <a href={`/stop/${stop.stopId}`} class="stop-card__title-link">
              {displayName}
            </a>
          </h2>
          <p class="stop-card__meta">
            <span class="stop-card__direction">{stop.directionLabel}</span>
            {distanceMeters != null ? (
              <span class="stop-card__distance">
                {" · "}
                {formatDistanceImperial(distanceMeters)}
              </span>
            ) : null}
          </p>
        </div>
      </header>
      )}

      {loading && !data ? (
        <ul class="arrivals-skeleton" aria-hidden="true">
          <li />
          <li />
          <li />
        </ul>
      ) : null}

      {error && !data ? (
        <p class="state-block__msg">Arrivals didn’t load.</p>
      ) : null}

      {data && arrivals.length === 0 && !loading ? (
        nextBusLine ? (
          <p class="stop-card__next-bus">{nextBusLine}</p>
        ) : (
          <p class="state-block__msg">
            {dropOff
              ? "No buses due to drop off in the next day."
              : "No SIM service in the next day."}
          </p>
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

      {detail && service && (data || !loading) ? (
        <StopAlsoRoutes
          stopId={stop.stopId}
          filter={travelDirectionFilter}
          source={service}
          presentRoutes={presentRoutes}
          dropOff={dropOff}
        />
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
}: {
  favorite: StopFavorite;
  direction?: CommuteDirection;
  highlightRoute?: string;
  embedded?: boolean;
}) {
  const { favoriteSet } = useRouteFavorites();
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const [routeStatus, setRouteStatus] = useState<
    Record<string, RouteStatusItem>
  >({});
  const [scheduleReliable, setScheduleReliable] = useState(true);
  useEffect(() => {
    void fetchRoutesStatus(direction)
      .then((status) => {
        setScheduleReliable(status.scheduleReliable !== false);
        const map: Record<string, RouteStatusItem> = {};
        for (const r of status.routes) map[r.shortName] = r;
        setRouteStatus(map);
      })
      .catch(() => undefined);
  }, [direction]);

  const { loading, error, refresh } = usePolling(async () => {
    setData(await fetchStopMonitoring(favorite.stopId));
  }, [favorite.stopId]);

  const lineRefs = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.arrivals.map((a) => a.routeShortName))];
  }, [data]);

  const arrivals = useMemo(
    () => scopedStopArrivals(data, highlightRoute, { stopId: favorite.stopId }),
    [data, highlightRoute, favorite.stopId],
  );

  const byRoute = useMemo(
    () => groupByRoute(arrivals, highlightRoute, favoriteSet),
    [arrivals, highlightRoute, favoriteSet],
  );

  const untrackedRunning = useMemo(() => {
    const routes = (highlightRoute ? [highlightRoute] : favorite.expressRoutes ?? [])
      .filter(isInRouteScope);
    if (!routes.length) return [];
    const present = new Set(arrivals.map((a) => a.routeShortName));
    if (!scheduleReliable) return [];
    return routes.filter((route) => {
      if (present.has(route)) return false;
      return routeStatus[route]?.running === true;
    });
  }, [arrivals, favorite.expressRoutes, routeStatus, highlightRoute, scheduleReliable]);

  const genericEmpty = emptyState(
    data,
    arrivals,
    untrackedRunning,
    error,
    scheduleReliable,
  );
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
  const walkMinutes = walkMinutesForStop(favorite.stopId);
  const distanceMeters = walkDistanceMetersForStop(favorite.stopId);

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
            <p class="stop-sub">{favorite.subtitle}</p>
            {distanceMeters != null ? (
              <p class="stop-walk-hint">{formatDistanceImperial(distanceMeters)}</p>
            ) : null}
          </div>
          <button
            type="button"
            class="btn-chunky btn-chunky--ghost"
            onClick={refresh}
            disabled={loading}
            aria-label="Refresh arrivals"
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
                Next scheduled around <strong>{formatScheduledAt(nextScheduled)}</strong>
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
              walkDistanceMeters={distanceMeters}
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
  favoriteRoutes: ReadonlySet<string> = new Set(),
): Array<[string, StopArrival[]]> {
  const map = new Map<string, StopArrival[]>();
  for (const a of arrivals) {
    const list = map.get(a.routeShortName) ?? [];
    list.push(a);
    map.set(a.routeShortName, list);
  }
  let routes = sortRoutesFavoritesFirst([...map.keys()], favoriteRoutes);
  if (primaryRoute) {
    routes = [
      primaryRoute,
      ...routes.filter((r) => r !== primaryRoute),
    ];
  }
  return routes.map((route) => [route, map.get(route)!] as [string, StopArrival[]]);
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
  scheduleReliable = true,
): string | null {
  if (!data && !error) return null;
  if (!data) return null;
  if (arrivals.length === 0 && untrackedRunning.length > 0) return null;
  if (arrivals.length === 0) {
    if (!scheduleReliable) return "No live buses tracked here right now.";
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