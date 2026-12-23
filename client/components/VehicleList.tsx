import { distinctVehicles, matchesVehicle, vehicleKey } from "@config/arrival-identity";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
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
  selectedBusId,
  onSelect,
}: {
  vehicles: VehiclePosition[];
  routeId: string;
  /** Bus (vehicleRef) to highlight; scrolled into view once per selection. */
  selectedBusId?: string | null;
  /** Called with the vehicleRef when a row is tapped (the shared map follows the URL). */
  onSelect?: (vehicleRef: string) => void;
}) {
  const groups = useMemo(() => groupAndSortVehicles(vehicles), [vehicles]);
  const showSectionHeadings = groups.length > 1;
  const listRef = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedBusId) {
      scrolledFor.current = null;
      return;
    }
    if (scrolledFor.current === selectedBusId) return;
    const row = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-bus-id]") ?? [])].find(
      (el) => el.dataset.busId === selectedBusId,
    );
    if (!row) return;
    scrolledFor.current = selectedBusId;
    row.scrollIntoView({ block: "nearest" });
  }, [selectedBusId, vehicles]);

  if (!vehicles.length) return null;

  return (
    <div class="bus-groups" ref={listRef}>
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
                key={vehicleKey(v) || undefined}
                vehicle={v}
                selected={matchesVehicle(v, selectedBusId)}
                onSelect={onSelect}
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
  for (const v of distinctVehicles(vehicles)) {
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

function BusRowCompact({
  vehicle,
  selected,
  onSelect,
}: {
  vehicle: VehiclePosition;
  selected: boolean;
  onSelect?: (vehicleRef: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = vehicleKey(vehicle);
  const location = titleCaseMtaLabel(vehicle.currentStopName);
  const status = vehicleProximityLabel(vehicle);

  return (
    <li
      class={`bus-row bus-row--compact${selected ? " bus-row--selected" : ""}`}
      data-bus-id={id || undefined}
    >
      <button
        type="button"
        class="bus-row-compact-btn"
        onClick={() => {
          setOpen((v) => !v);
          if (id) onSelect?.(id);
        }}
        aria-expanded={open}
        aria-current={selected ? "true" : undefined}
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