import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRoute, useSearch } from "wouter";
import { DEFAULT_STOP_FAVORITES, buildFromCityStopFavorites } from "@config/favorites";
import { SITE_BRAND, SITE_TITLE } from "@config/site-share";
import { SaveStopButton } from "../components/SaveStopButton";
import { RefreshButton } from "../components/ui/RefreshButton";
import { StopCard } from "../components/StopCard";
import { StateBlock } from "../components/ui/StateBlock";
import {
  fetchGtfsGeoBundle,
  fetchStopInfo,
  fetchStopMonitoring,
  loadedGtfsGeoBundle,
  recentStopMonitoring,
} from "../lib/api";
import { mtaLabelForWrappedDisplay, stopCode, titleCaseMtaLabel } from "../lib/mta-label";
import type {
  NearbySimStop,
  ServiceAlert,
  StopInfoPayload,
  StopArrival,
  StopMonitoringPayload,
} from "../lib/types";
import { dedupeArrivals, preferLiveOverScheduled } from "@config/arrival-identity";
import { usePolling } from "../hooks/usePolling";
import { useScene } from "../shell/scene";
import { useSheetSnap } from "../shell/BottomSheet";
import { effectiveLineFilter, lineFilterPredicate } from "@config/line-filter";
import { directionLabelForSimStop } from "@config/nearby-sim-stops";
import {
  classifyArrivalSemanticDirection,
  semanticAlightDirectionsAtStop,
  semanticDirectionsAtStop,
} from "@config/route-travel-semantic";
import { isInRouteScope } from "@config/scope";
import {
  arrivalBoardableAtStop,
  arrivalDropsOffAtStop,
  stopIsDropOff,
} from "@config/stop-route-service";
import {
  gtfsDirectionIdForTravelFilter,
  travelFilterFromGtfsDirectionId,
} from "@config/travel-direction-filter";
import { mapDirectionFilter } from "../lib/travel-direction-layer";
import { MapFilterNotes } from "../components/MapFilterNotes";
import { StopExtras } from "../components/StopExtras";
import { loadPlanNet } from "../lib/plan-net";
import {
  LATER_MAX_HOURS,
  laterScheduledArrivals,
  nextLaterHours,
} from "../lib/later-departures";
import { scopedStopArrivals } from "../lib/stop-card-arrivals";
import type { Net } from "@planner";

/** Merge monitoring payloads of a stop cluster: one list per route, soonest first, same bus once. */
function mergeMonitoring(payloads: StopMonitoringPayload[]): StopMonitoringPayload {
  if (payloads.length === 1) return payloads[0];
  const sorted = payloads
    .flatMap((p) => p.arrivals)
    .sort((a, b) => (a.minutesAway ?? Infinity) - (b.minutesAway ?? Infinity));
  const arrivals = dedupeArrivals(sorted, { onDuplicate: preferLiveOverScheduled });
  const alerts = new Map<string, ServiceAlert>();
  for (const p of payloads) for (const al of p.alerts) alerts.set(al.situationId, al);
  const canceledTripIds = [
    ...new Set(payloads.flatMap((p) => p.canceledTripIds ?? [])),
  ].sort();
  return { ...payloads[0], arrivals, alerts: [...alerts.values()], canceledTripIds };
}

type StopBasics = Pick<StopInfoPayload, "name" | "lat" | "lon">;

/** Name and place from the stop catalog in memory, so the header never waits for a request. */
function catalogStop(stopId: string): StopBasics | null {
  return loadedGtfsGeoBundle()?.stops[stopId] ?? null;
}

/** What Nearby already showed for these stops; a cluster needs all of them. */
function recentArrivals(stopIds: string[]): StopMonitoringPayload | null {
  const payloads = stopIds.flatMap((id) => recentStopMonitoring(id) ?? []);
  return payloads.length && payloads.length === stopIds.length ? mergeMonitoring(payloads) : null;
}

export function StopView() {
  const scene = useScene();
  const { lineFilter, userLocation, setScene } = scene;
  const [, params] = useRoute("/stop/:id");
  const stopId = decodeURIComponent(params?.id ?? "");
  const search = useSearch();
  const qs = useMemo(() => new URLSearchParams(search), [search]);
  const highlightRoute = qs.get("route") ?? undefined;
  const labelOverride = qs.get("label") ?? undefined;
  const stopsParam = qs.get("stops") ?? "";
  const stopIds = useMemo(() => {
    const ids = stopsParam.split(",").map((s) => s.trim()).filter(Boolean);
    return [...new Set([stopId, ...ids])].filter(Boolean);
  }, [stopId, stopsParam]);
  const idsKey = stopIds.join(",");

  const [info, setInfo] = useState<StopBasics | null>(() => catalogStop(stopId));
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<StopMonitoringPayload | null>(() => recentArrivals(stopIds));
  const [geo, setGeo] = useState(loadedGtfsGeoBundle);
  const [laterHours, setLaterHours] = useState(0);
  const [laterNet, setLaterNet] = useState<Net | null>(null);
  const [laterLoading, setLaterLoading] = useState(false);
  const [laterError, setLaterError] = useState(false);
  const [laterAnchorMs, setLaterAnchorMs] = useState<number | null>(null);

  useEffect(() => {
    void fetchGtfsGeoBundle()
      .then(setGeo)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setInfo(catalogStop(stopId));
    setNotFound(false);
    setData(recentArrivals(stopIds));
    setLaterHours(0);
    setLaterNet(null);
    setLaterLoading(false);
    setLaterError(false);
    setLaterAnchorMs(null);
    if (!stopId) return undefined;
    let cancelled = false;
    void fetchStopInfo(stopId)
      .then((payload) => {
        if (!cancelled) setInfo(payload);
      })
      .catch((err: unknown) => {
        if (!cancelled && err instanceof Error && err.message === "API 404") setNotFound(true);
      });
    return () => {
      cancelled = true;
    };
  }, [stopId, idsKey]);

  const { loading, error, refresh } = usePolling(async () => {
    const results = await Promise.allSettled(stopIds.map((id) => fetchStopMonitoring(id)));
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (!ok.length) throw new Error("Could not load arrivals");
    setData(mergeMonitoring(ok));
  }, [idsKey]);

  // Layers line filter; a `?route=` highlight always shows.
  const routeAllowed = useMemo(
    () => lineFilterPredicate(effectiveLineFilter(lineFilter, highlightRoute)),
    [lineFilter, highlightRoute],
  );
  const shownData = useMemo(
    () =>
      data && routeAllowed
        ? { ...data, arrivals: data.arrivals.filter((a) => routeAllowed(a.routeShortName)) }
        : data,
    [data, routeAllowed],
  );

  const name = useMemo(() => {
    const known = [...DEFAULT_STOP_FAVORITES, ...buildFromCityStopFavorites()].find(
      (s) => s.stopId === stopId,
    );
    return titleCaseMtaLabel(labelOverride ?? info?.name ?? known?.label ?? `Stop ${stopCode(stopId)}`);
  }, [stopId, labelOverride, info]);

  useEffect(() => {
    document.title = `${name} · ${SITE_BRAND}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [name]);

  useSheetSnap("half");

  // Set when every bus here goes one way, boarding or dropping off. The page and the map then say
  // that way, even if the direction filter is the other one; read once, so the map's button still works on this page.
  const onlyDirection = useMemo(() => {
    if (!geo) return null;
    const ways = new Set(
      stopIds.flatMap((id) => [
        ...semanticDirectionsAtStop(id, geo, isInRouteScope),
        ...semanticAlightDirectionsAtStop(id, geo, isInRouteScope),
      ]),
    );
    return ways.size === 1 ? travelFilterFromGtfsDirectionId([...ways][0]!) : null;
  }, [idsKey, geo]);
  const filterDirection = useRef(scene.travelDirectionFilter);
  filterDirection.current = scene.travelDirectionFilter;
  useEffect(() => {
    if (!onlyDirection) return;
    if (filterDirection.current === "all" || filterDirection.current === onlyDirection) return;
    setScene({ pageDirection: onlyDirection });
    return () => setScene({ pageDirection: null });
  }, [idsKey, onlyDirection, setScene]);
  const stopDirection = onlyDirection ?? mapDirectionFilter(scene);
  const dropOff = useMemo(
    () =>
      geo != null &&
      stopIds.every((id) => stopIsDropOff(id, stopDirection, geo, isInRouteScope)),
    [idsKey, geo, stopDirection],
  );

  const directionLabel = useMemo(() => {
    if (!geo || !info) return "";
    return directionLabelForSimStop(
      stopId,
      stopDirection,
      geo,
      { lat: info.lat, lon: info.lon },
      userLocation ?? undefined,
    );
  }, [stopId, stopDirection, geo, info, userLocation]);

  const nearby = useMemo<NearbySimStop>(
    () => ({
      stopId,
      name,
      lat: info?.lat ?? 0,
      lon: info?.lon ?? 0,
      walkMinutes: 0,
      distanceMeters: 0,
      directionLabel,
    }),
    [stopId, name, info, directionLabel],
  );

  const shownArrivals = useMemo(
    () =>
      scopedStopArrivals(
        shownData,
        highlightRoute,
        geo ? { stopId, ...geo } : undefined,
        dropOff ? stopDirection : undefined,
      ),
    [shownData, highlightRoute, geo, stopId, dropOff, stopDirection],
  );

  const later = useMemo(() => {
    if (!laterNet || laterHours <= 0 || laterAnchorMs == null) {
      return { arrivals: [] as StopArrival[], scheduleEnded: false, coverageLabel: null as string | null };
    }
    const result = laterScheduledArrivals({
      net: laterNet,
      stopIds,
      hours: laterHours,
      nowMs: laterAnchorMs,
      shown: shownArrivals,
      canceledTripIds: shownData?.canceledTripIds,
    });
    const wanted = gtfsDirectionIdForTravelFilter(stopDirection);
    const arrivals = result.arrivals.filter((arrival) => {
      if (highlightRoute && arrival.routeShortName !== highlightRoute) return false;
      if (routeAllowed && !routeAllowed(arrival.routeShortName)) return false;
      if (geo) {
        const allowed = stopIds.some((id) =>
          dropOff
            ? arrivalDropsOffAtStop(arrival, id, stopDirection, geo)
            : arrivalBoardableAtStop(arrival, id, geo),
        );
        if (!allowed) return false;
        if (wanted !== null) {
          const semantic = classifyArrivalSemanticDirection(arrival, stopId, geo, isInRouteScope);
          if (semantic !== null && semantic !== wanted) return false;
        }
      }
      return true;
    });
    return { ...result, arrivals };
  }, [
    laterNet,
    laterHours,
    laterAnchorMs,
    stopIds,
    shownArrivals,
    shownData,
    highlightRoute,
    routeAllowed,
    geo,
    dropOff,
    stopDirection,
    stopId,
  ]);

  const showLaterButton =
    !dropOff && laterHours < LATER_MAX_HOURS && !later.scheduleEnded && (Boolean(shownData) || Boolean(error));

  async function showLaterDepartures() {
    if (laterLoading || laterHours >= LATER_MAX_HOURS) return;
    setLaterLoading(true);
    setLaterError(false);
    try {
      const net = laterNet ?? (await loadPlanNet());
      setLaterNet(net);
      setLaterAnchorMs((prev) => prev ?? Date.now());
      setLaterHours((hours) => nextLaterHours(hours));
    } catch {
      setLaterError(true);
    } finally {
      setLaterLoading(false);
    }
  }

  if (notFound) {
    return (
      <StateBlock
        message={`We couldn't find stop ${stopId}.`}
        detail="Check the number, or search for a stop by name."
        action={
          <a href="/" class="ui-btn ui-btn--secondary">
            Go to Arrivals
          </a>
        }
      />
    );
  }

  return (
    <section class="detail-page stop-view" aria-labelledby="stop-view-title">
      <header class="detail-header">
        <div class="detail-header__titles">
          <h1 id="stop-view-title" class="detail-title">
            {mtaLabelForWrappedDisplay(name)}
          </h1>
          <p class="detail-meta">
            {dropOff ? (
              <>
                Drop-off only
                {" · "}
              </>
            ) : null}
            {directionLabel ? (
              <>
                {directionLabel}
                {" · "}
              </>
            ) : null}
            Stop {stopCode(stopId)}
          </p>
        </div>
        <SaveStopButton stopId={stopId} name={name} />
        <RefreshButton label="Refresh arrivals" loading={loading} onClick={refresh} />
      </header>
      <MapFilterNotes />
      <StopCard
        nearby={nearby}
        nearbyMonitoring={{ data: shownData, loading, error: Boolean(error) }}
        highlightRoute={highlightRoute}
        service={geo ?? undefined}
        travelDirectionFilter={stopDirection}
        dropOff={dropOff}
        laterArrivals={later.arrivals}
        detail
      />
      {showLaterButton || later.scheduleEnded || laterError ? (
        <div class="later-departures">
          {showLaterButton ? (
            <button
              type="button"
              class="ui-btn ui-btn--secondary"
              disabled={laterLoading}
              onClick={() => void showLaterDepartures()}
            >
              {laterLoading ? "Loading later departures…" : "Show later departures"}
            </button>
          ) : null}
          {later.scheduleEnded && later.coverageLabel ? (
            <p class="later-departures__end">The schedule ends {later.coverageLabel}.</p>
          ) : null}
          {laterError ? (
            <p class="later-departures__end">Later departures didn’t load.</p>
          ) : null}
        </div>
      ) : null}
      <StopExtras lat={info?.lat} lon={info?.lon} mode="bus" />
    </section>
  );
}
