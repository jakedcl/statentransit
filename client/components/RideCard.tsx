import { useEffect, useRef, useState } from "preact/hooks";
import type { StopRouteServiceSource } from "@config/stop-route-service";
import { usePolling } from "../hooks/usePolling";
import { fetchStopLiveBuses } from "../lib/api";
import { formatNyTime } from "../lib/format";
import { titleCaseMtaLabel } from "../lib/mta-label";
import {
  getOffStops,
  rideArrival,
  rideDirection,
  rideStatus,
  type RideStatus,
} from "../lib/ride-status";
import { nextStopIndex, vehicleNumber } from "../lib/route-timeline";
import type {
  RouteLayoutDirection,
  StopMonitoringPayload,
  VehiclePosition,
} from "../lib/types";

/** For a rider already on the bus: pick a stop, then watch the stops and minutes left to it. */
export function RideCard({
  busId,
  vehicle,
  directions,
  routeId,
  service,
  offStopId,
  onPickStop,
  onDone,
}: {
  busId: string;
  /** Undefined while loading, null when the bus is not in the live feed. */
  vehicle: VehiclePosition | null | undefined;
  directions: RouteLayoutDirection[];
  routeId: string;
  service?: StopRouteServiceSource;
  offStopId: string | null;
  onPickStop: (stopId: string) => void;
  onDone: () => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    cardRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const [live, setLive] = useState<{ stopId: string; payload: StopMonitoringPayload } | null>(null);
  const { error } = usePolling(
    async () => {
      if (!offStopId) return;
      setLive({ stopId: offStopId, payload: await fetchStopLiveBuses(offStopId) });
    },
    [offStopId],
    false,
  );

  const direction = vehicle ? rideDirection(directions, vehicle) : null;
  const offStop = directions.flatMap((d) => d.stops).find((s) => s.stopId === offStopId);
  const offName = offStop ? titleCaseMtaLabel(offStop.name) : "your stop";
  const feed = live && live.stopId === offStopId ? live.payload : null;
  const status =
    vehicle && direction && offStopId
      ? rideStatus(
          direction,
          vehicle,
          offStopId,
          feed ? rideArrival(feed.arrivals, vehicle, busId) : null,
        )
      : null;

  const isNext = status?.kind === "next";
  useEffect(() => {
    // Android only; iPhones have no web vibration, so the card also changes color.
    if (isNext) navigator.vibrate?.([200, 100, 200]);
  }, [isNext]);

  const stops = vehicle && direction ? getOffStops(direction, vehicle, routeId, service) : [];
  const nextStop =
    vehicle && direction ? direction.stops[nextStopIndex(direction.stops, vehicle)] : undefined;
  const number = vehicleNumber(vehicle?.vehicleRef);
  const waiting = status?.kind === "unlisted" && !feed;
  const { headline, detail } = rideText({ vehicle, status, waiting, failed: Boolean(error), offName });

  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      class={`ride-card${isNext ? " ride-card--next" : ""}`}
      aria-label="Your ride"
    >
      <div class="ride-card__head">
        <h2 class="ride-card__title">You’re on {number ? `bus ${number}` : "this bus"}</h2>
        <button type="button" class="ride-card__done" aria-label="End ride" onClick={onDone}>
          Done
        </button>
      </div>
      <div role="status">
        {headline ? <p class="ride-card__status">{headline}</p> : null}
        {detail ? <p class="ride-card__detail">{detail}</p> : null}
      </div>
      {nextStop && !isNext ? (
        <p class="ride-card__detail">Next stop: {titleCaseMtaLabel(nextStop.name)}</p>
      ) : null}
      {vehicle && vehicle.trackingState !== "live" ? (
        <p class="ride-card__detail">This bus hasn’t reported lately, so times may be off.</p>
      ) : null}
      {status && feed && error ? (
        <p class="ride-card__detail">Couldn’t update. Times may be old.</p>
      ) : null}
      {stops.length ? (
        <label class="ride-card__field">
          Where are you getting off?
          <select
            class="ride-card__select"
            value={stops.some((s) => s.stopId === offStopId) ? (offStopId ?? "") : ""}
            onChange={(e) => {
              if (e.currentTarget.value) onPickStop(e.currentTarget.value);
            }}
          >
            <option value="" disabled>
              Choose your stop
            </option>
            {stops.map((s) => (
              <option key={s.stopId} value={s.stopId}>
                {titleCaseMtaLabel(s.name)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </section>
  );
}

function rideText({
  vehicle,
  status,
  waiting,
  failed,
  offName,
}: {
  vehicle: VehiclePosition | null | undefined;
  status: RideStatus | null;
  waiting: boolean;
  failed: boolean;
  offName: string;
}): { headline: string | null; detail: string | null } {
  if (vehicle === undefined) return { headline: null, detail: "Finding your bus…" };
  if (vehicle === null) {
    return {
      headline: "Can’t see this bus right now",
      detail: "It’s missing from the live feed. This updates if it comes back.",
    };
  }
  if (!status) return { headline: null, detail: null };
  if (waiting) {
    return failed
      ? { headline: null, detail: "Couldn’t load the time to your stop. Trying again soon." }
      : { headline: null, detail: "Getting the time to your stop…" };
  }
  switch (status.kind) {
    case "next":
      return { headline: "Your stop is next", detail: arrivalText(offName, status) };
    case "passed":
      return { headline: "Your stop has passed", detail: `The bus is past ${offName}.` };
    case "unlisted":
      return {
        headline: null,
        detail: `No live time for ${offName}. Check that this bus stops there.`,
      };
    case "riding": {
      const { stopsBefore } = status;
      return {
        headline:
          stopsBefore === null
            ? "On the way"
            : `${stopsBefore} ${stopsBefore === 1 ? "stop" : "stops"} before yours`,
        detail: arrivalText(offName, status),
      };
    }
  }
}

function arrivalText(
  offName: string,
  { minutes, expectedAt }: { minutes: number | null; expectedAt: string | null },
): string {
  if (minutes === null) return offName;
  const away = minutes < 1 ? "under a minute" : `about ${minutes} min`;
  return `${offName} in ${away}${expectedAt ? ` (${formatNyTime(expectedAt)})` : ""}`;
}
