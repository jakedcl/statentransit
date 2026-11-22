import { useState } from "preact/hooks";
import { milesFromMeters, stopsAwayLabel } from "../lib/format";
import type { VehiclePosition } from "../lib/types";
import { OccupancyMeter } from "./OccupancyMeter";
import { RouteBullet } from "./RouteBullet";

export function VehicleList({
  vehicles,
  routeId,
}: {
  vehicles: VehiclePosition[];
  routeId: string;
}) {
  if (!vehicles.length) {
    return null;
  }

  return (
    <ul class="bus-list">
      {vehicles.map((v) => (
        <BusRow
          key={v.vehicleRef ?? `${v.currentStopName}-${v.destinationName}`}
          vehicle={v}
          routeId={routeId}
        />
      ))}
    </ul>
  );
}

function BusRow({ vehicle, routeId }: { vehicle: VehiclePosition; routeId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <li class="bus-row">
      <button
        type="button"
        class="bus-row-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <div class="bus-row-top">
          <RouteBullet route={vehicle.routeShortName || routeId} large />
          <span class="bus-row-dest">{shortDest(vehicle.destinationName)}</span>
        </div>
        <p class="bus-row-next">
          At <strong>{vehicle.currentStopName ?? "—"}</strong>
        </p>
        <OccupancyMeter occupancy={vehicle.occupancy} />
        {vehicle.proximityText || vehicle.numberOfStopsAway != null ? (
          <p class="bus-row-meta">
            {stopsAwayLabel(vehicle.numberOfStopsAway, vehicle.proximityText)}
            {vehicle.distanceFromStopMeters != null
              ? ` · ${milesFromMeters(vehicle.distanceFromStopMeters)}`
              : ""}
          </p>
        ) : null}
      </button>
      {open ? (
        <p class="chip chip-inline">
          {vehicle.trackingState !== "live"
            ? vehicle.trackingState.replaceAll("_", " ")
            : "Live tracking"}
        </p>
      ) : null}
    </li>
  );
}

function shortDest(name: string): string {
  return name.length > 36 ? `${name.slice(0, 34)}…` : name;
}