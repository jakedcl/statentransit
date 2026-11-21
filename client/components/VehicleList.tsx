import {
  formatObservationAge,
  formatOccupancyFrom,
  milesFromMeters,
  stopsAwayLabel,
} from "../lib/format";
import type { VehiclePosition } from "../lib/types";

export function VehicleList({ vehicles }: { vehicles: VehiclePosition[] }) {
  if (!vehicles.length) {
    return <p class="empty">No buses on the map for this route right now.</p>;
  }

  return (
    <ul class="arrival-list">
      {vehicles.map((v) => (
        <li key={v.vehicleRef ?? `${v.currentStopName}-${v.destinationName}`} class="arrival">
          <div class="arrival-top">
            <span class="route-badge">{v.routeShortName}</span>
            <span class="minutes">{v.destinationName}</span>
          </div>
          <p class="subtle">
            Next: {v.currentStopName ?? "—"}
          </p>
          <p class="subtle">
            {stopsAwayLabel(v.numberOfStopsAway, v.proximityText)}
            {v.distanceFromStopMeters != null
              ? ` · ${milesFromMeters(v.distanceFromStopMeters)}`
              : ""}
          </p>
          {formatOccupancyFrom(v.occupancy) ? (
            <p class="subtle">Riders: {formatOccupancyFrom(v.occupancy)}</p>
          ) : null}
          <p class="subtle">{formatObservationAge(v.observationAgeSeconds)}</p>
        </li>
      ))}
    </ul>
  );
}