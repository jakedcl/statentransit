import { useMemo, useState } from "preact/hooks";
import { isInRouteScope } from "@config/scope";
import { fetchStopMonitoring } from "../../lib/api";
import { titleCaseMtaLabel } from "../../lib/mta-label";
import type { StopArrival, StopMonitoringPayload } from "../../lib/types";
import { usePolling } from "../../hooks/usePolling";
import { ArrivalRow } from "../ArrivalRow";
import { RouteBadge } from "../ui/RouteBadge";
import { IconButton } from "../ui/IconButton";
import { IconX } from "../ui/Icons";

function mergeArrivals(
  payloads: (StopMonitoringPayload | null)[],
): StopArrival[] {
  const all: StopArrival[] = [];
  for (const p of payloads) {
    if (!p) continue;
    for (const a of p.arrivals) {
      if (!isInRouteScope(a.routeShortName)) continue;
      all.push(a);
    }
  }
  all.sort((a, b) => {
    const ma = a.minutesAway ?? 9999;
    const mb = b.minutesAway ?? 9999;
    if (ma !== mb) return ma - mb;
    return a.routeShortName.localeCompare(b.routeShortName);
  });
  return all;
}

function groupByRoute(arrivals: StopArrival[]): Map<string, StopArrival[]> {
  const map = new Map<string, StopArrival[]>();
  for (const a of arrivals) {
    const list = map.get(a.routeShortName) ?? [];
    list.push(a);
    map.set(a.routeShortName, list);
  }
  return map;
}

export function MapMergedStopCard({
  name,
  stopIds,
  onClose,
}: {
  name: string;
  stopIds: string[];
  onClose: () => void;
}) {
  const [byStop, setByStop] = useState<
    Record<string, StopMonitoringPayload | null>
  >({});

  const { loading, error, refresh } = usePolling(async () => {
    const entries = await Promise.all(
      stopIds.map(async (id) => {
        try {
          return [id, await fetchStopMonitoring(id)] as const;
        } catch {
          return [id, null] as const;
        }
      }),
    );
    const next: Record<string, StopMonitoringPayload | null> = {};
    for (const [id, payload] of entries) next[id] = payload;
    setByStop(next);
  }, [stopIds.join(",")]);

  const arrivals = useMemo(
    () => mergeArrivals(Object.values(byStop)),
    [byStop],
  );
  const byRoute = useMemo(() => groupByRoute(arrivals), [arrivals]);
  const displayName = titleCaseMtaLabel(name);

  return (
    <aside class="map-card" aria-label={`Arrivals at ${displayName}`}>
      <header class="map-card__head">
        <h2 class="map-card__title">{displayName}</h2>
        <IconButton label="Close selection" onClick={onClose}>
          <IconX />
        </IconButton>
      </header>
      {error ? (
        <p class="map-card__meta state-friendly">Couldn’t load arrivals.</p>
      ) : null}
      <div class="map-stop-arrivals" aria-busy={loading}>
        {[...byRoute.entries()].map(([route, rows]) => (
          <section class="map-stop-route" key={route}>
            <RouteBadge route={route} />
            <ul class="map-stop-arrival-list">
              {rows.slice(0, 3).map((a, i) => (
                <li key={`${route}-${i}`}>
                  <ArrivalRow arrival={a} />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!loading && !arrivals.length ? (
          <p class="map-card__meta">No live arrivals right now.</p>
        ) : null}
      </div>
      <button
        type="button"
        class="map-card__link"
        onClick={refresh}
        disabled={loading}
      >
        {loading ? "Refreshing…" : "Refresh arrivals"}
      </button>
    </aside>
  );
}