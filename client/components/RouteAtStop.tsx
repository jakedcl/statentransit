import { useState } from "preact/hooks";
import type { StopArrival } from "../lib/types";
import {
  formatMinutes,
  formatNyTime,
  formatObservationAge,
  punctualityLabel,
  stopsAwayLabel,
} from "../lib/format";
import { shortHeadsign } from "../lib/mta-label";
import { OccupancyMeter } from "./OccupancyMeter";
import { RouteBullet } from "./RouteBullet";

export function RouteAtStop({
  route,
  arrivals,
}: {
  route: string;
  arrivals: StopArrival[];
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const next = arrivals[0];
  const then = arrivals[1];

  if (!next) return null;

  return (
    <article class="route-at-stop">
      <button
        type="button"
        class="route-at-stop-main"
        onClick={() => setDetailsOpen((v) => !v)}
        aria-expanded={detailsOpen}
      >
        <div class="route-at-stop-head">
          <RouteBullet route={route} large />
          <div class="hero-minutes" aria-live="polite">
            {heroMinutes(next.minutesAway)}
            <span class="hero-unit">min</span>
          </div>
        </div>
        <p class="route-dest">{shortHeadsign(next.destinationName)}</p>
        <OccupancyMeter occupancy={next.occupancy} />
        {then ? (
          <p class="then-line">
            then <strong>{formatMinutes(then.minutesAway)}</strong>
          </p>
        ) : (
          <p class="then-hint tap-hint">Tap for schedule &amp; tracking details</p>
        )}
      </button>

      {detailsOpen ? (
        <div class="route-at-stop-details">
          <DetailChips arrival={next} />
          {then ? (
            <>
              <p class="then-heading">Also coming</p>
              <DetailChips arrival={then} />
            </>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function DetailChips({ arrival }: { arrival: StopArrival }) {
  const punct = punctualityLabel(
    arrival.schedulePunctuality,
    arrival.scheduleDeltaMinutes,
  );
  return (
    <div class="chip-row">
      {stopsAwayLabel(arrival.numberOfStopsAway, arrival.proximityText) ? (
        <span class="chip">
          {stopsAwayLabel(arrival.numberOfStopsAway, arrival.proximityText)}
        </span>
      ) : null}
      {punct ? <span class="chip chip-warn">{punct}</span> : null}
      <span class="chip">
        Sched {formatNyTime(arrival.aimedArrivalTime)} · Est{" "}
        {formatNyTime(arrival.expectedArrivalTime)}
      </span>
      <span class="chip">{formatObservationAge(arrival.observationAgeSeconds)}</span>
      {arrival.trackingState !== "live" ? (
        <span class="chip chip-warn">{arrival.trackingState.replaceAll("_", " ")}</span>
      ) : null}
    </div>
  );
}

function heroMinutes(min: number | null): string {
  if (min === null) return "—";
  if (min <= 0) return "0";
  return String(min);
}
