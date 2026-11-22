import { useMemo, useState } from "preact/hooks";
import { formatObservationAge, vehicleProximityLabel } from "../lib/format";
import {
  headsignGroupKey,
  sectionHeadingForDest,
  shortHeadsign,
  titleCaseMtaLabel,
  vehicleProgressScore,
} from "../lib/mta-label";
import type { VehiclePosition } from "../lib/types";
import { CrowdingBadge } from "./CrowdingBadge";
import { OccupancyMeter } from "./OccupancyMeter";

export function VehicleList({
  vehicles,
}: {
  vehicles: VehiclePosition[];
  routeId: string;
}) {
  const groups = useMemo(() => groupAndSortVehicles(vehicles), [vehicles]);
  const showSectionHeadings = groups.length > 1;

  if (!vehicles.length) return null;

  return (
    <div class="bus-groups">
      {groups.map((group) => (
        <section key={group.key} class="bus-group">
          {showSectionHeadings ? (
            <h3 class="bus-group-title">
              {sectionHeadingForDest(group.sampleDestination)}
            </h3>
          ) : null}
          <ul class="bus-list bus-list--compact">
            {group.vehicles.map((v) => (
              <BusRowCompact
                key={v.vehicleRef ?? `${v.currentStopName}-${v.observationAgeSeconds}`}
                vehicle={v}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function groupAndSortVehicles(vehicles: VehiclePosition[]) {
  const map = new Map<string, { sampleDestination: string; vehicles: VehiclePosition[] }>();
  for (const v of vehicles) {
    const key = headsignGroupKey(v.destinationName);
    const bucket = map.get(key) ?? {
      sampleDestination: v.destinationName,
      vehicles: [],
    };
    bucket.vehicles.push(v);
    map.set(key, bucket);
  }
  const groups = [...map.values()].map((g) => ({
    key: headsignGroupKey(g.sampleDestination),
    sampleDestination: g.sampleDestination,
    short: shortHeadsign(g.sampleDestination),
    vehicles: [...g.vehicles].sort(
      (a, b) => vehicleProgressScore(a) - vehicleProgressScore(b),
    ),
  }));
  groups.sort((a, b) => a.short.localeCompare(b.short));
  return groups;
}

function BusRowCompact({ vehicle }: { vehicle: VehiclePosition }) {
  const [open, setOpen] = useState(false);
  const location = titleCaseMtaLabel(vehicle.currentStopName);
  const status = vehicleProximityLabel(vehicle);

  return (
    <li class="bus-row bus-row--compact">
      <button
        type="button"
        class="bus-row-compact-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span class="bus-row-compact-loc">{location}</span>
        <span class="bus-row-compact-mid">{status}</span>
        <span class="bus-row-occ">
          <OccupancyMeter occupancy={vehicle.occupancy} compact />
          <CrowdingBadge occupancy={vehicle.occupancy} compact />
        </span>
      </button>
      {open ? (
        <div class="bus-row-compact-detail">
          <p class="bus-row-detail-line">
            {shortHeadsign(vehicle.destinationName)}
          </p>
          <p class="bus-row-detail-line">
            {formatObservationAge(vehicle.observationAgeSeconds)}
            {vehicle.trackingState !== "live"
              ? ` · ${vehicle.trackingState.replaceAll("_", " ")}`
              : " · Live"}
          </p>
        </div>
      ) : null}
    </li>
  );
}