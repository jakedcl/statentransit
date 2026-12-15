import { arrivalIdentityKey } from "@config/arrival-identity";
import { useState } from "preact/hooks";
import type { StopArrival } from "../lib/types";
import {
  formatMinutesWithUnit,
  formatNyTime,
  formatScheduledAt,
  formatObservationAge,
  punctualityLabel,
  stopsAwayLabel,
} from "../lib/format";
import { shortHeadsign } from "../lib/mta-label";
import { formatDistanceImperial } from "@config/distance-format";
import { leaveInMinutes, leaveNowLabel, tooFarToCatch } from "@config/walking";
import { CrowdingBadge } from "./CrowdingBadge";
import { OccupancyMeter } from "./OccupancyMeter";
import { RoutePillLink } from "./ui/RoutePill";
import { MAX_ARRIVALS_PER_ROUTE } from "../lib/stop-card-arrivals";
import { ArrivalTime } from "./ui/ArrivalTime";

export function RouteAtStop({
  route,
  arrivals,
  walkMinutes,
  walkDistanceMeters,
}: {
  route: string;
  arrivals: StopArrival[];
  walkMinutes?: number | null;
  walkDistanceMeters?: number | null;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const visible = arrivals.slice(0, MAX_ARRIVALS_PER_ROUTE);
  const next = visible[0];
  const more = visible.slice(1);

  if (!next) return null;

  const nextScheduled = next.trackingState === "scheduled";

  const leaveIn =
    walkMinutes != null ? leaveInMinutes(next.minutesAway, walkMinutes) : null;
  const missed =
    walkMinutes != null && tooFarToCatch(next.minutesAway, walkMinutes);
  const leaveLabel = missed ? "Too far to catch" : leaveNowLabel(leaveIn);
  const showLeave = leaveLabel != null;

  const destination = shortHeadsign(next.destinationName);
  const toggleLabel = [
    `${route} to ${destination}`,
    showLeave
      ? leaveLabel
      : nextScheduled
        ? `scheduled ${formatScheduledAt(next.aimedArrivalTime)}`
        : next.minutesAway === 0
          ? "now"
          : next.minutesAway != null
            ? `${next.minutesAway} ${next.minutesAway === 1 ? "minute" : "minutes"}`
            : "time unavailable",
    detailsOpen ? "collapse details" : "expand details",
  ].join(", ");

  return (
    <article class={`route-at-stop${nextScheduled ? " route-at-stop--scheduled" : ""}`}>
      <div class="route-at-stop-main">
        <div class="route-at-stop-head">
          <RoutePillLink route={route} size="bullet" />
          {showLeave ? (
            <p class="hero-leave" aria-live="polite">
              {leaveLabel}
            </p>
          ) : nextScheduled ? (
            <p class="hero-scheduled" aria-live="polite">
              Scheduled {formatScheduledAt(next.aimedArrivalTime)}
            </p>
          ) : (
            <div class="hero-minutes" aria-live="polite">
              <ArrivalTime minutes={next.minutesAway} />
            </div>
          )}
        </div>
        <button
          type="button"
          class="route-at-stop-toggle"
          onClick={() => setDetailsOpen((v) => !v)}
          aria-expanded={detailsOpen}
          aria-label={toggleLabel}
        >
          <p class="route-dest">{destination}</p>
          {showLeave && next.minutesAway != null ? (
            <p class="hero-bus-sub">
              {next.minutesAway > 0 ? "Bus in " : "Bus "}
              <strong>{formatMinutesWithUnit(next.minutesAway)}</strong>
              {walkDistanceMeters != null ? (
                <> · {formatDistanceImperial(walkDistanceMeters)}</>
              ) : null}
            </p>
          ) : null}
          <div class="route-occ-row">
            <OccupancyMeter occupancy={next.occupancy} />
            <CrowdingBadge occupancy={next.occupancy} compact />
          </div>
          {more.length ? (
            <ul class="route-at-stop-upcoming" aria-label="More buses on this line">
              {more.map((arrival, index) => (
                <li class="then-line" key={arrivalKey(arrival, index)}>
                  then{" "}
                  {arrival.trackingState === "scheduled" ? (
                    <strong>Scheduled {formatScheduledAt(arrival.aimedArrivalTime)}</strong>
                  ) : (
                    <strong>{formatMinutesWithUnit(arrival.minutesAway)}</strong>
                  )}
                  <span class="route-at-stop-upcoming__dest">
                    {" "}
                    · {shortHeadsign(arrival.destinationName)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="then-hint tap-hint">Tap for schedule &amp; tracking details</p>
          )}
        </button>
      </div>

      {detailsOpen ? (
        <div class="route-at-stop-details">
          <DetailChips arrival={next} />
          {more.length ? <p class="then-heading">Also coming</p> : null}
          {more.map((arrival, index) => (
            <DetailChips
              key={arrivalKey(arrival, index)}
              arrival={arrival}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}

function arrivalKey(arrival: StopArrival, index: number): string {
  return arrivalIdentityKey(arrival) || String(index);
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