import { useEffect, useMemo, useState } from "preact/hooks";
import { filterPlanApproachingBuses, planShapeFromOption } from "@config/plan-trip-vehicles";
import { IconBus, IconWalk } from "../ui/Icons";
import { RoutePill } from "../ui/RoutePill";
import { formatDistanceImperial } from "@config/distance-format";
import { formatNyTime, titleCaseMtaLabel } from "../../lib/format";
import { fetchRouteVehicles } from "../../lib/api";
import { vehicleProgressScore } from "../../lib/mta-label";
import type { TripPlanOption, VehiclePosition } from "../../lib/types";
import { TimelineBus } from "../RouteStopsList";

const LIVE_BUS_POLL_MS = 30_000;
const MAX_LIVE_BUSES = 3;

export function ResultCard({
  option,
  selected,
  onSelect,
}: {
  option: TripPlanOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const now = Date.now();
  const wait = option.waitMinutes == null
    ? null
    : Math.max(0, Math.round(option.waitMinutes));
  const arriveTime = option.totalMinutesEstimate == null
    ? null
    : formatNyTime(new Date(now + option.totalMinutesEstimate * 60_000).toISOString());
  const [liveBuses, setLiveBuses] = useState<VehiclePosition[]>([]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const { vehicles } = await fetchRouteVehicles(option.routeShortName);
        if (cancelled) return;
        const approaching = filterPlanApproachingBuses(vehicles, planShapeFromOption(option))
          .filter((v) => v.trackingState === "live")
          .sort((a, b) => vehicleProgressScore(a) - vehicleProgressScore(b))
          .slice(0, MAX_LIVE_BUSES);
        setLiveBuses(approaching);
      } catch {
        if (!cancelled) setLiveBuses([]);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), LIVE_BUS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [option]);

  const liveArrivals = option.nextArrivals.filter((arrival) => arrival.trackingState === "live");
  const live = liveArrivals.length > 0;
  const service = live ? "Live" : "Scheduled";
  const arrivals = live ? liveArrivals : option.nextArrivals.filter(
    (arrival) => arrival.trackingState !== "cancelled" &&
      arrival.trackingState !== "no_scheduled_service",
  );
  const times = arrivals.map((arrival) => {
    if (!live) return formatNyTime(arrival.aimedArrivalTime);
    if (arrival.expectedArrivalTime) return formatNyTime(arrival.expectedArrivalTime);
    if (arrival.minutesAway == null) return "—";
    return formatNyTime(new Date(now + arrival.minutesAway * 60_000).toISOString());
  });
  const nextTimes = [...new Set(times.filter((time) => time !== "—"))]
    .slice(0, 2)
    .map((time) => time.replace(/ [AP]M$/, ""));
  const scheduledTimes = useMemo(
    () =>
      live || nextTimes.length > 0 || liveBuses.length > 0
        ? []
        : [...new Set((option.scheduledDepartures ?? []).map((iso) => formatNyTime(iso)))]
            .filter((time) => time !== "—")
            .map((time) => time.replace(/ [AP]M$/, "")),
    [live, nextTimes.length, liveBuses.length, option.scheduledDepartures],
  );
  const showNoLiveBusYet =
    wait === null &&
    arriveTime === null &&
    scheduledTimes.length === 0 &&
    liveBuses.length === 0 &&
    !live &&
    nextTimes.length === 0;

  return (
    <div role="listitem">
    <button
      type="button"
      class={`plan-result plan-result__hit${selected ? " plan-result--selected" : ""}`}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span class="plan-result__chrome">
        <span class="plan-result__head">
          <span class="plan-result__head-main">
            <RoutePill route={option.routeShortName} />
            {arriveTime ? (
              <span class="plan-result__arrive">
                Arrive {wait === null ? "about " : ""}{arriveTime}
              </span>
            ) : showNoLiveBusYet ? (
              <span class="plan-result__arrive">No live bus yet</span>
            ) : null}
          </span>
          {wait === 0 ? (
            <span class="plan-result__now">Now</span>
          ) : wait !== null ? (
            <span class="plan-result__departure">
              <span class="plan-result__mins-big">{wait}</span>
              <span class="plan-result__detail">min</span>
            </span>
          ) : null}
        </span>
      </span>

      <span class="plan-result__steps">
        <span class="plan-result__step">
          <IconWalk class="plan-result__step-icon" />
          <span>
            <span class="plan-result__stop">{titleCaseMtaLabel(option.boardStopName)}</span>
            <span class="plan-result__detail">
              {formatDistanceImperial(option.walkToMeters)} · board here
            </span>
          </span>
        </span>
        <span class="plan-result__step">
          <IconBus class="plan-result__step-icon" />
          <span>
            <span class="plan-result__stop">{titleCaseMtaLabel(option.alightStopName)}</span>
            <span class="plan-result__detail">
              Ride {Math.round(option.rideMinutesEstimate)} min · get off here
            </span>
          </span>
        </span>
        <span class="plan-result__step">
          <IconWalk class="plan-result__step-icon" />
          <span class="plan-result__detail">
            {formatDistanceImperial(option.walkFromMeters)} to destination
          </span>
        </span>
      </span>

      {liveBuses.length > 0 ? (
        <ul class="plan-result__buses route-stops__buses" aria-label="Buses approaching your stop">
          {liveBuses.map((vehicle) => (
            <TimelineBus key={vehicle.vehicleRef ?? `${vehicle.lat}-${vehicle.lon}`} vehicle={vehicle} selected={false} />
          ))}
        </ul>
      ) : scheduledTimes.length > 0 ? (
        <span class="plan-result__footer">Next scheduled {scheduledTimes.join(", ")}</span>
      ) : live || nextTimes.length > 0 ? (
        <span class={`plan-result__footer${live ? " plan-result__footer--live" : ""}`}>
          {`${service}${nextTimes.length ? ` · next ${nextTimes.join(", ")}` : ""}`}
        </span>
      ) : liveBuses.length === 0 && !scheduledTimes.length ? (
        <span class="plan-result__footer">No buses on the way yet</span>
      ) : null}
    </button>
    </div>
  );
}

export function ResultCardSkeleton() {
  return (
    <div class="plan-result-skeleton" aria-hidden="true">
      <div class="plan-result__hit plan-result__hit--skeleton">
        <span class="plan-result__head">
          <span class="plan-result__head-main">
            <span class="plan-result__placeholder plan-result__placeholder--badge" />
            <span class="plan-result__placeholder plan-result__placeholder--title" />
          </span>
          <span class="plan-result__placeholder plan-result__placeholder--wait" />
        </span>
        <span class="plan-result__steps">
          {[0, 1, 2].map((step) => (
            <span class="plan-result__step" key={step}>
              <span class="plan-result__placeholder plan-result__placeholder--icon" />
              <span>
                {step < 2 ? <span class="plan-result__placeholder plan-result__placeholder--title" /> : null}
                <span class="plan-result__placeholder plan-result__placeholder--detail" />
              </span>
            </span>
          ))}
        </span>
        <span class="plan-result__footer">
          <span class="plan-result__placeholder plan-result__placeholder--detail" />
        </span>
      </div>
    </div>
  );
}