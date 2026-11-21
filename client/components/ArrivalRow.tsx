import type { StopArrival } from "../lib/types";
import {
  formatMinutes,
  formatNyTime,
  formatOccupancy,
  formatObservationAge,
  punctualityLabel,
  stopsAwayLabel,
} from "../lib/format";

export function ArrivalRow({ arrival }: { arrival: StopArrival }) {
  const punct = punctualityLabel(
    arrival.schedulePunctuality,
    arrival.scheduleDeltaMinutes,
  );
  const occupancy = formatOccupancy(arrival);
  const stops = stopsAwayLabel(
    arrival.numberOfStopsAway,
    arrival.proximityText,
  );

  return (
    <li class="arrival">
      <div class="arrival-top">
        <span class="route-badge">{arrival.routeShortName}</span>
        <span class="minutes">{formatMinutes(arrival.minutesAway)}</span>
      </div>
      <p class="subtle">{arrival.destinationName}</p>
      <p class="subtle">
        {stops}
        {arrival.trackingState !== "live" ? ` · ${trackingShort(arrival.trackingState)}` : ""}
      </p>
      <p class="subtle">
        Scheduled {formatNyTime(arrival.aimedArrivalTime)} · Expected{" "}
        {formatNyTime(arrival.expectedArrivalTime)}
        {punct ? (
          <span class={`punct punct-${arrival.schedulePunctuality}`}>
            {" "}
            · {punct}
          </span>
        ) : null}
      </p>
      {occupancy ? <p class="subtle">Riders: {occupancy}</p> : null}
      <p class="subtle">
        {formatObservationAge(arrival.observationAgeSeconds)}
      </p>
    </li>
  );
}

function trackingShort(state: StopArrival["trackingState"]): string {
  switch (state) {
    case "cancelled":
      return "Cancelled";
    case "stale":
      return "Stale tracking";
    case "not_monitored":
      return "Not tracked";
    case "no_scheduled_service":
      return "No scheduled service";
    default:
      return "";
  }
}