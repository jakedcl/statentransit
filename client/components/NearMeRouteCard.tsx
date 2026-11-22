import { useState } from "preact/hooks";
import { fetchStopMonitoring } from "../lib/api";
import { formatDistanceImperial, walkMinutesFromMeters } from "../lib/geo";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { NearbyStopResult, StopArrival } from "../lib/types";
import { usePolling } from "../hooks/usePolling";
import { RouteAtStop } from "./RouteAtStop";

export function NearMeRouteCard({ hit }: { hit: NearbyStopResult }) {
  const [arrivals, setArrivals] = useState<StopArrival[]>([]);
  const [hasData, setHasData] = useState(false);

  const { loading, error } = usePolling(async () => {
    const payload = await fetchStopMonitoring(hit.stopId);
    const routeArrivals = payload.arrivals.filter(
      (a) => a.routeShortName === hit.routeShortName,
    );
    setArrivals(routeArrivals);
    setHasData(true);
  }, [hit.stopId, hit.routeShortName]);

  const walkMin =
    hit.walkMinutes ?? walkMinutesFromMeters(hit.distanceMeters);
  const distance =
    hit.distanceLabel ?? formatDistanceImperial(hit.distanceMeters);

  return (
    <article class="near-me-card">
      <header class="near-me-card-head">
        <p class="near-me-route">{hit.routeShortName}</p>
        <p class="near-me-stop">{titleCaseMtaLabel(hit.stopName)}</p>
        <p class="near-me-walk">
          ~{walkMin} min walk · {distance}
        </p>
      </header>
      {loading && !hasData ? (
        <p class="state-friendly">Loading arrivals…</p>
      ) : null}
      {error && !hasData ? (
        <p class="state-friendly">Couldn’t load arrivals for this stop.</p>
      ) : null}
      {arrivals.length ? (
        <RouteAtStop route={hit.routeShortName} arrivals={arrivals} />
      ) : hasData ? (
        <p class="route-untracked-msg">Running — next bus not tracked yet</p>
      ) : null}
    </article>
  );
}