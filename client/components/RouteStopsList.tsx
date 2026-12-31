import { matchesVehicle, vehicleKey } from "@config/arrival-identity";
import { useEffect, useMemo, useRef } from "preact/hooks";
import { busMinutesLabel, passengerLabel, placeVehicles, vehicleNumber } from "../lib/route-timeline";
import { vehicleProximityLabel } from "../lib/format";
import { titleCaseMtaLabel } from "../lib/mta-label";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import { routeStopSections } from "../lib/route-stop-sections";
import { closestBoardableStopIndex } from "../lib/timeline-you-are-here";
import type { RouteLayoutDirection, VehiclePosition } from "../lib/types";
import { CrowdingBadge } from "./CrowdingBadge";
import { OccupancyMeter } from "./OccupancyMeter";
import { stopPageHref } from "../lib/route-hrefs";
import { useSlideOnChange } from "../lib/motion";
import { formatScheduledAt } from "../lib/format";
import {
  scheduledTimeForStop,
  type RouteNextTimes,
} from "../lib/route-next-times";

/**
 * One direction of a route as an MTA-Bus-Time-style timeline: stops in order, and each live bus
 * shown under the stop it is heading to (proximity, minutes, passengers, bus number).
 */
export function RouteStopsList({
  direction,
  directions,
  vehicles,
  selectedBusId,
  onSelectBus,
  onRideBus,
  riding = false,
  routeId,
  service,
  userLocation,
  nextTimes,
}: {
  direction: RouteLayoutDirection;
  /** All directions, to place buses that do not carry a direction id. */
  directions: RouteLayoutDirection[];
  vehicles: VehiclePosition[];
  selectedBusId?: string | null;
  onSelectBus?: (vehicleRef: string) => void;
  /** Offered on the selected bus: "I'm on this bus". */
  onRideBus?: (vehicleRef: string) => void;
  /** The rider is on the selected bus; the ride card above the list is what they watch. */
  riding?: boolean;
  routeId?: string;
  service?: StopRouteServiceSource;
  userLocation?: { lat: number; lon: number } | null;
  /** Next scheduled departure per stop. Null until the shared schedule has loaded. */
  nextTimes?: RouteNextTimes | null;
}) {
  const { byStop, unplaced } = useMemo(
    () => placeVehicles(direction, directions, vehicles),
    [direction, directions, vehicles],
  );
  const listRef = useRef<HTMLDivElement>(null);
  // Follows the direction toggle: the right-hand choice comes in from the right.
  useSlideOnChange(listRef, direction.directionId, {
    x: directions.indexOf(direction) > 0 ? 24 : -24,
  });
  const scrolledFor = useRef<string | null>(null);

  // Bring the selected bus into view once per selection (and again after switching direction).
  const scrollKey = selectedBusId ? `${direction.directionId}:${selectedBusId}` : null;
  useEffect(() => {
    if (!scrollKey || !selectedBusId) {
      scrolledFor.current = null;
      return;
    }
    if (scrolledFor.current === scrollKey) return;
    if (riding) {
      scrolledFor.current = scrollKey;
      return;
    }
    const row = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-bus-id]") ?? [])].find(
      (el) => el.dataset.busId === selectedBusId,
    );
    if (!row) return;
    scrolledFor.current = scrollKey;
    row.scrollIntoView({ block: "center", behavior: "auto" });
  }, [scrollKey, selectedBusId, vehicles, riding]);

  const youAreHereIndex = useMemo(
    () =>
      routeId
        ? closestBoardableStopIndex(direction, routeId, service, userLocation)
        : null,
    [direction, routeId, service, userLocation],
  );

  const sections = useMemo(
    () => routeStopSections(direction, routeId, service),
    [direction, routeId, service],
  );

  if (!direction.stops.length) return null;

  const busRows = (buses: VehiclePosition[]) => (
    <ul class="route-timeline__buses">
      {buses.map((v) => (
        <TimelineBus
          key={vehicleKey(v) || undefined}
          vehicle={v}
          selected={matchesVehicle(v, selectedBusId)}
          onSelect={onSelectBus}
          onRide={riding ? undefined : onRideBus}
        />
      ))}
    </ul>
  );

  const pickupIndexes = sections ? new Set(sections.pickup) : null;
  const stopRows = (indexes: number[], dropOff = false) =>
    indexes.map((index, position) => {
      const stop = direction.stops[index]!;
      const buses = byStop.get(index) ?? [];
      const pickup = !dropOff && (pickupIndexes ? pickupIndexes.has(index) : true);
      const scheduledAt = pickup
        ? scheduledTimeForStop(nextTimes?.byStop.get(stop.stopId), buses.length > 0)
        : null;
      return (
        <li
          key={stop.stopId}
          class={`route-timeline__stop${buses.length ? " route-timeline__stop--has-bus" : ""}${
            dropOff ? " route-timeline__stop--dropoff" : ""
          }${position === 0 ? " route-timeline__stop--first" : ""}${
            position === indexes.length - 1 ? " route-timeline__stop--last" : ""
          }`}
          data-stop-id={stop.stopId}
        >
          <a class="route-timeline__link" href={stopPageHref(stop.stopId)}>
            <span class="route-timeline__name">{titleCaseMtaLabel(stop.name)}</span>
            {scheduledAt != null ? (
              <span class="route-timeline__when route-timeline__when--scheduled">
                {formatScheduledAt(new Date(scheduledAt).toISOString())}
              </span>
            ) : null}
            {youAreHereIndex === index ? (
              <span class="route-timeline__you" aria-label="You are here">
                <span class="route-timeline__you-dot" aria-hidden="true" />
                You are here
              </span>
            ) : null}
          </a>
          {buses.length ? busRows(buses) : null}
        </li>
      );
    });

  const crossing = sections?.passing.flatMap((index) => byStop.get(index) ?? []) ?? [];
  const toStatenIsland = direction.directionId === 1;
  const noBus = !byStop.size && !unplaced.length;
  const noScheduledService = noBus && nextTimes && !nextTimes.any;
  const nextDeparture = noBus && nextTimes?.any ? Math.min(...nextTimes.byStop.values()) : null;

  return (
    <div class="route-stops" ref={listRef}>
      {nextDeparture !== null ? (
        <p class="route-stops__none" role="status">
          Next scheduled departure in this direction at {formatScheduledAt(new Date(nextDeparture).toISOString())}.
        </p>
      ) : null}
      {noScheduledService ? (
        <p class="route-stops__none" role="status">
          No buses in the next 3 hours.
        </p>
      ) : null}
      {unplaced.length ? (
        <ul class="route-timeline__buses route-timeline__buses--loose" aria-label="Other buses">
          {unplaced.map((v) => (
            <TimelineBus
              key={vehicleKey(v) || undefined}
              vehicle={v}
              selected={matchesVehicle(v, selectedBusId)}
              onSelect={onSelectBus}
              onRide={riding ? undefined : onRideBus}
            />
          ))}
        </ul>
      ) : null}
      {sections ? (
        <>
          <h2 class="route-stops__heading" id="route-pickup">
            {toStatenIsland ? "Pick up in Manhattan" : "Pick up on Staten Island"}
          </h2>
          <ol class="route-timeline" aria-labelledby="route-pickup">
            {stopRows(sections.pickup)}
          </ol>
          {crossing.length ? (
            <section aria-labelledby="route-crossing">
              <h2 class="route-stops__heading" id="route-crossing">
                On the highway, no stops
              </h2>
              {busRows(crossing)}
            </section>
          ) : null}
          <h2 class="route-stops__heading" id="route-dropoff">
            {toStatenIsland ? "Drop off on Staten Island" : "Drop off in Manhattan"}
          </h2>
          <ol class="route-timeline" aria-labelledby="route-dropoff">
            {stopRows(sections.dropoff, true)}
          </ol>
        </>
      ) : (
        <ol class="route-timeline">{stopRows(direction.stops.map((_, index) => index))}</ol>
      )}
    </div>
  );
}

export function TimelineBus({
  vehicle,
  selected,
  onSelect,
  onRide,
}: {
  vehicle: VehiclePosition;
  selected: boolean;
  onSelect?: (vehicleRef: string) => void;
  onRide?: (vehicleRef: string) => void;
}) {
  const proximity = vehicleProximityLabel(vehicle);
  const minutes = busMinutesLabel(vehicle.minutesAway);
  const passengers = passengerLabel(vehicle.occupancy);
  const id = vehicleKey(vehicle);
  const number = vehicleNumber(vehicle.vehicleRef);
  const stale = vehicle.trackingState !== "live" ? vehicle.trackingState.replaceAll("_", " ") : null;
  const status = vehicle.trackingState === "stale"
    ? "Last reported"
    : [minutes, proximity === "—" ? null : proximity].filter(Boolean).join(" · ");
  return (
    <li
      class={`route-bus${selected ? " route-bus--selected" : ""}`}
      data-bus-id={id || undefined}
    >
      <button
        type="button"
        class="route-bus__btn"
        aria-pressed={selected}
        aria-label={`Bus ${number ?? ""} ${status}`.replace(/\s+/g, " ").trim()}
        disabled={!id}
        onClick={() => {
          if (id) onSelect?.(id);
        }}
      >
        <span class="route-bus__main">
          <span class="route-bus__status">{status || "On the way"}</span>
          {number ? (
            <span class="route-bus__number">
              <BusGlyph />
              {number}
            </span>
          ) : null}
        </span>
        <span class="route-bus__meta">
          <OccupancyMeter occupancy={vehicle.occupancy} />
          {passengers ? <span class="route-bus__pax">{passengers}</span> : null}
          <CrowdingBadge occupancy={vehicle.occupancy} compact />
          {stale ? <span class="route-bus__stale">{stale}</span> : null}
        </span>
      </button>
      {selected && id && onRide ? (
        <button type="button" class="route-bus__ride" onClick={() => onRide(id)}>
          I’m on this bus
        </button>
      ) : null}
    </li>
  );
}

function BusGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1v-1.5h-7V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 4 16V5a2 2 0 0 1 1-2Zm0 3v5h14V6H5Zm2.5 8a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm9 0a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z"
      />
    </svg>
  );
}
