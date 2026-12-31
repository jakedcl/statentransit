import { distinctVehicles, matchesVehicle } from "@config/arrival-identity";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useLocation, useRoute, useSearch } from "wouter";
import { routeColorForTone, routeLabel } from "../lib/route-display";
import { isInRouteScope } from "@config/scope";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { AlertChip } from "../components/AlertChip";
import { RideCard } from "../components/RideCard";
import { RouteStopsList } from "../components/RouteStopsList";
import { VehicleList } from "../components/VehicleList";
import { FavoriteRouteButton } from "../components/FavoriteRouteButton";
import { RouteOperatingHoursCaption } from "../components/RouteOperatingHoursCaption";
import { RoutePill } from "../components/ui/RoutePill";
import { Button } from "../components/ui/Button";
import { StateBlock } from "../components/ui/StateBlock";
import { useCommuteDirection } from "../hooks/useCommuteDirection";
import {
  cachedRouteLayout,
  fetchBusAlerts,
  fetchGtfsGeoBundle,
  fetchRouteLayout,
  loadedGtfsGeoBundle,
} from "../lib/api";
import { useRouteVehicles } from "../hooks/useRouteVehicles";
import { defaultDirectionId } from "../lib/route-timeline";
import { mtaLabelForWrappedDisplay, titleCaseMtaLabel } from "../lib/mta-label";
import type {
  RouteLayoutDirection,
  RouteLayoutPayload,
  ServiceAlert,
} from "../lib/types";
import { readUserLocation } from "../lib/user-location";
import { RefreshButton } from "../components/ui/RefreshButton";
import { useSheetHeaderTools } from "../shell/SheetHeaderTools";
import { useScene } from "../shell/scene";
import { routeStopSections } from "../lib/route-stop-sections";
import {
  commuteDirectionForTravelFilter,
  gtfsDirectionIdForTravelFilter,
  travelFilterFromGtfsDirectionId,
} from "@config/travel-direction-filter";
import { useSheetScrollAtHalf, useSheetSnap } from "../shell/BottomSheet";
import { loadPlanNet } from "../lib/plan-net";
import {
  minuteBucket,
  nextDeparturesForDirection,
  type RouteNextTimes,
} from "../lib/route-next-times";
import type { Net } from "@planner";

/**
 * Route in the sheet as a timeline: the stops of one direction in order, with each live bus
 * under the stop it is heading to. The shared map highlights the line (and the `?bus=`
 * vehicle) from the URL, so there is no map in here.
 */
export function RouteView() {
  const [, params] = useRoute("/route/:id");
  const routeId = routeLabel(decodeURIComponent(params?.id ?? ""));
  const [path, navigate] = useLocation();
  const query = new URLSearchParams(useSearch());
  const selectedBusId = query.get("bus");
  // "I'm on this bus" lives in the URL, so a reload or Back keeps the ride.
  const riding = Boolean(selectedBusId) && query.get("ride") === "1";
  const getOffStopId = riding ? query.get("off") : null;
  const [layout, setLayout] = useState<RouteLayoutPayload | null>(() => cachedRouteLayout(routeId));
  const [feedAlerts, setFeedAlerts] = useState<ServiceAlert[]>([]);
  const [layoutSettled, setLayoutSettled] = useState(false);
  const [routeMissing, setRouteMissing] = useState(false);
  const [geo, setGeo] = useState(loadedGtfsGeoBundle);
  const [planNet, setPlanNet] = useState<Net | null>(null);
  const [scheduleMinute, setScheduleMinute] = useState(() => minuteBucket(Date.now()));
  const { userLocation: sceneUserLocation, pageDirection, travelDirectionFilter, setScene } = useScene();
  const userLocation = useMemo(() => {
    if (sceneUserLocation) return sceneUserLocation;
    const stored = readUserLocation();
    return stored ? { lat: stored.lat, lon: stored.lon } : null;
  }, [sceneUserLocation]);

  useEffect(() => {
    void fetchGtfsGeoBundle()
      .then(setGeo)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadPlanNet()
      .then((net) => {
        if (!cancelled) setPlanNet(net);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const tick = () => setScheduleMinute(minuteBucket(Date.now()));
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useSheetSnap("half");
  useSheetScrollAtHalf();
  const { direction: commuteFromLocation } = useCommuteDirection();
  const commute = commuteDirectionForTravelFilter(travelDirectionFilter) ?? commuteFromLocation;
  // In the scene, so the map shows the direction picked here (and its button changes this list).
  const pickedDirection = pageDirection ? gtfsDirectionIdForTravelFilter(pageDirection) : null;
  const pickDirection = (directionId: number) =>
    setScene({ pageDirection: travelFilterFromGtfsDirectionId(directionId === 1 ? 1 : 0) });

  const { data, loading, error, refresh, mapOnly } = useRouteVehicles(routeId, !riding);

  useEffect(() => {
    void fetchBusAlerts([routeId])
      .then((payload) => setFeedAlerts(payload.alerts))
      .catch(() => setFeedAlerts([]));
  }, [routeId]);

  useEffect(() => {
    setRouteMissing(false);
    setLayout(cachedRouteLayout(routeId));
    setLayoutSettled(false);
    void fetchRouteLayout(routeId)
      .then((payload) => {
        setLayout(payload);
        setLayoutSettled(true);
      })
      .catch((err: unknown) => {
        setLayoutSettled(true);
        setLayout(null);
        // Only a route outside the SIM scope counts as "not found"; a real route with no layout yet is not.
        if (err instanceof Error && err.message === "API 404" && !isInRouteScope(routeId)) {
          setRouteMissing(true);
        }
      });
  }, [routeId]);

  // A new route or a newly selected bus re-opens on that bus's direction.
  useEffect(() => {
    setScene({ pageDirection: null });
    return () => setScene({ pageDirection: null });
  }, [routeId, selectedBusId, setScene]);

  useEffect(() => {
    document.title = `${routeId} · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [routeId]);

  const vehicles = useMemo(() => distinctVehicles(data?.vehicles ?? []), [data]);
  // Map positions can pick the selected bus’s direction, but without a
  // next stop they cannot place a bus on the timeline.
  const timelineVehicles = useMemo(() => {
    const rows = mapOnly ? vehicles.filter(v => v.nextStopId) : vehicles;
    if (!error) return rows;
    return rows.map(v => ({ ...v, trackingState: "stale" as const, minutesAway: null }));
  }, [vehicles, mapOnly, error]);
  const liveCount = error || mapOnly ? 0 : vehicles.filter(v => v.trackingState === "live").length;

  const headerTools = useMemo(
    () => (
      <div class="sheet-route-tools">
        {liveCount > 0 ? (
          <p class="detail-meta detail-meta--live" aria-live="polite">
            <span class="detail-live-dot" aria-hidden="true" />
            <span>{liveCount} live</span>
          </p>
        ) : null}
        <RefreshButton label="Refresh route" loading={loading} onClick={refresh} />
      </div>
    ),
    [liveCount, loading, refresh],
  );
  useSheetHeaderTools(headerTools);
  const empty = !loading && !error && data && vehicles.length === 0;
  const directions = layout?.directions ?? [];
  const autoDirection = useMemo(
    () => defaultDirectionId(directions, vehicles, selectedBusId, commute),
    [directions, vehicles, selectedBusId, commute],
  );
  // Switching the map to both directions keeps the list on the one being read.
  const lastShownId = useRef<number | null>(null);
  const keptDirection = pageDirection === "all" ? lastShownId.current : null;
  const activeDirection =
    directions.find((d) => d.directionId === (pickedDirection ?? keptDirection ?? autoDirection)) ??
    directions[0] ??
    null;
  const activeId = activeDirection?.directionId ?? null;
  lastShownId.current = activeId;

  // A tapped bus can run against the direction filter: the map follows it instead of hiding it.
  useEffect(() => {
    if (pageDirection !== null || travelDirectionFilter === "all") return;
    if (activeId !== 0 && activeId !== 1) return;
    const shown = travelFilterFromGtfsDirectionId(activeId);
    if (shown !== travelDirectionFilter) setScene({ pageDirection: shown });
  }, [pageDirection, travelDirectionFilter, activeId, setScene]);

  const mergedAlerts = [...feedAlerts, ...(data?.alerts ?? [])];

  const nextTimes = useMemo<RouteNextTimes | null>(() => {
    if (!planNet || !activeDirection || (activeId !== 0 && activeId !== 1)) return null;
    return nextDeparturesForDirection({
      net: planNet,
      routeId,
      directionId: activeId,
      stopIds: activeDirection.stops.map((stop) => stop.stopId),
      nowMs: scheduleMinute * 60_000,
    });
  }, [planNet, activeDirection, activeId, routeId, scheduleMinute]);

  const selectBus = (ref: string) => {
    if (riding && ref === selectedBusId) return;
    navigate(`${path}?bus=${encodeURIComponent(ref)}`, { replace: true });
  };
  const rideBus = (ref: string, offStopId?: string) =>
    navigate(
      `${path}?bus=${encodeURIComponent(ref)}&ride=1${
        offStopId ? `&off=${encodeURIComponent(offStopId)}` : ""
      }`,
      { replace: true },
    );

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
    <section
      class="detail-page route-view"
      aria-busy={loading}
      style={{ "--route-line": routeColorForTone(routeId) }}
    >
      <header class="detail-header detail-header--route">
        <div class="detail-header__main">
          <h1 class="detail-title detail-title--badge" aria-label={`Route ${routeId}`}>
            <RoutePill route={routeId} size="header" />
          </h1>
          <RouteOperatingHoursCaption
            caption={layout?.operatingHoursCaption}
            segments={layout?.operatingHoursSegments}
          />
        </div>
        <FavoriteRouteButton route={routeId} />
      </header>

      {riding && selectedBusId && directions.length ? (
        <RideCard
          key={selectedBusId}
          busId={selectedBusId}
          vehicle={data && !mapOnly ? (timelineVehicles.find((v) => matchesVehicle(v, selectedBusId)) ?? null) : undefined}
          directions={directions}
          routeId={routeId}
          service={geo ?? undefined}
          offStopId={getOffStopId}
          onPickStop={(stopId) => rideBus(selectedBusId, stopId)}
          onDone={() => navigate(`${path}?bus=${encodeURIComponent(selectedBusId)}`, { replace: true })}
        />
      ) : null}

      {mergedAlerts.length ? <AlertChip alerts={mergedAlerts} lineFilter={[routeId]} /> : null}

      {error && data ? (
        <p class="detail-meta" role="status">
          {mapOnly
            ? "Live stop updates unavailable. Bus locations are on the map."
            : "Couldn’t update. Showing last known bus positions."}
        </p>
      ) : null}

      {error && !data ? (
        <StateBlock
          message="Live bus updates unavailable."
          action={
            <Button variant="primary" onClick={refresh}>
              Retry
            </Button>
          }
        />
      ) : null}

      {empty ? <StateBlock message="No buses on this route right now." /> : null}

      {directions.length > 1 && activeDirection ? (
        <DirectionToggle
          directions={directions}
          activeId={activeDirection.directionId}
          routeId={routeId}
          service={geo ?? undefined}
          onPick={pickDirection}
        />
      ) : null}

      {activeDirection ? (
        <section class="route-view__section" aria-label="Stops">
          <RouteStopsList
            direction={activeDirection}
            directions={directions}
            vehicles={timelineVehicles}
            selectedBusId={selectedBusId}
            onSelectBus={selectBus}
            onRideBus={rideBus}
            riding={riding}
            routeId={routeId}
            service={geo ?? undefined}
            userLocation={userLocation}
            nextTimes={nextTimes}
          />
        </section>
      ) : !layoutSettled ? (
        <p class="detail-meta" role="status">
          Loading stops…
        </p>
      ) : (
        <>
          {data && !error && timelineVehicles.length > 0 ? (
            <section class="route-view__section" aria-label="Buses">
              <h2 class="route-view__heading">Buses</h2>
              <VehicleList
                vehicles={timelineVehicles}
                routeId={routeId}
                selectedBusId={selectedBusId}
                onSelect={selectBus}
              />
            </section>
          ) : null}
          <section class="route-view__section" aria-label="Stops">
            <p class="detail-meta">Stop list isn't available for this route.</p>
          </section>
        </>
      )}
    </section>
  );
}

function terminalName(direction: RouteLayoutDirection, dropoffs?: number[]): string {
  const last = direction.stops[dropoffs?.at(-1) ?? direction.stops.length - 1];
  return last
    ? mtaLabelForWrappedDisplay(titleCaseMtaLabel(last.name))
    : "";
}

/** "To Manhattan / To Staten Island", each with the last stop underneath. */
function DirectionToggle({
  directions,
  activeId,
  routeId,
  service,
  onPick,
}: {
  directions: RouteLayoutDirection[];
  activeId: number;
  routeId: string;
  service?: StopRouteServiceSource;
  onPick: (directionId: number) => void;
}) {
  return (
    <div class="route-direction" role="group" aria-label="Route direction">
      {directions.map((dir) => {
        const active = dir.directionId === activeId;
        return (
          <button
            key={dir.directionId}
            type="button"
            class={`route-direction__btn${active ? " route-direction__btn--active" : ""}`}
            aria-pressed={active}
            onClick={() => onPick(dir.directionId)}
          >
            <span class="route-direction__label">{dir.directionLabel}</span>
            <span class="route-direction__terminal">{terminalName(dir, routeStopSections(dir, routeId, service)?.dropoff)}</span>
          </button>
        );
      })}
    </div>
  );
}
