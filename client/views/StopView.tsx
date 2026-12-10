import { useEffect, useMemo, useState } from "preact/hooks";
import { useRoute, useSearch } from "wouter";
import { DEFAULT_STOP_FAVORITES, buildFromCityStopFavorites } from "@config/favorites";
import { SaveStopButton } from "../components/SaveStopButton";
import { StopCard } from "../components/StopCard";
import { StateBlock } from "../components/ui/StateBlock";
import { fetchGtfsGeoBundle, fetchStopInfo, fetchStopMonitoring } from "../lib/api";
import type { GtfsGeoBundle } from "../lib/types";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type {
  NearbySimStop,
  ServiceAlert,
  StopArrival,
  StopInfoPayload,
  StopMonitoringPayload,
} from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { useScene, useSceneFields } from "../shell/scene";
import { useSheetSnap } from "../shell/BottomSheet";

const STOP_FOCUS_ZOOM = 16;

/** Merge monitoring payloads of a stop cluster: one list per route, soonest first, same bus once. */
function mergeMonitoring(payloads: StopMonitoringPayload[]): StopMonitoringPayload {
  if (payloads.length === 1) return payloads[0];
  const seen = new Set<string>();
  const arrivals: StopArrival[] = [];
  const sorted = payloads
    .flatMap((p) => p.arrivals)
    .sort((a, b) => (a.minutesAway ?? Infinity) - (b.minutesAway ?? Infinity));
  for (const a of sorted) {
    if (a.vehicleRef) {
      const key = `${a.routeShortName}|${a.vehicleRef}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    arrivals.push(a);
  }
  const alerts = new Map<string, ServiceAlert>();
  for (const p of payloads) for (const al of p.alerts) alerts.set(al.situationId, al);
  return { ...payloads[0], arrivals, alerts: [...alerts.values()] };
}

export function StopView() {
  const { travelDirectionFilter } = useScene();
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

  const [info, setInfo] = useState<StopInfoPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState<StopMonitoringPayload | null>(null);
  const [geo, setGeo] = useState<GtfsGeoBundle | null>(null);

  useEffect(() => {
    void fetchGtfsGeoBundle()
      .then(setGeo)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setInfo(null);
    setNotFound(false);
    setData(null);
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
  }, [stopId]);

  const { loading, error, refresh } = usePolling(async () => {
    const results = await Promise.allSettled(stopIds.map((id) => fetchStopMonitoring(id)));
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    if (!ok.length) throw new Error("Could not load arrivals");
    setData(mergeMonitoring(ok));
  }, [idsKey]);

  const name = useMemo(() => {
    const known = [...DEFAULT_STOP_FAVORITES, ...buildFromCityStopFavorites()].find(
      (s) => s.stopId === stopId,
    );
    return titleCaseMtaLabel(labelOverride ?? info?.name ?? known?.label ?? `Stop ${stopId}`);
  }, [stopId, labelOverride, info]);

  useEffect(() => {
    document.title = `${name} · Staten Transit`;
    return () => {
      document.title = "Staten Transit";
    };
  }, [name]);

  const focus = useMemo(
    () => (info ? { lat: info.lat, lon: info.lon, zoom: STOP_FOCUS_ZOOM } : null),
    [info],
  );
  useSceneFields({ focus });
  useSheetSnap("half");

  const nearby = useMemo<NearbySimStop>(
    () => ({
      stopId,
      name,
      lat: info?.lat ?? 0,
      lon: info?.lon ?? 0,
      walkMinutes: 0,
      distanceMeters: 0,
      directionLabel: "",
    }),
    [stopId, name, info],
  );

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
    <section class="detail-page stop-view" aria-label={name}>
      <header class="detail-header">
        <div class="detail-header__titles">
          <h1 class="detail-title">{name}</h1>
          <p class="detail-meta">Stop {stopId}</p>
        </div>
        <SaveStopButton stopId={stopId} name={name} />
        <button
          type="button"
          class="icon-btn"
          onClick={refresh}
          disabled={loading}
          aria-label="Refresh arrivals"
          title="Refresh arrivals"
        >
          {loading ? "…" : "↻"}
        </button>
      </header>
      <StopCard
        nearby={nearby}
        nearbyMonitoring={{ data, loading, error: Boolean(error), refresh }}
        highlightRoute={highlightRoute}
        service={geo ?? undefined}
        travelDirectionFilter={travelDirectionFilter}
        detail
      />
    </section>
  );
}
