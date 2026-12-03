import { useId } from "preact/hooks";
import { IconBus, IconWalk } from "../ui/Icons";
import { RouteBadge } from "../ui/RouteBadge";
import { formatNyTime, titleCaseMtaLabel } from "../../lib/format";
import type { TripPlanOption } from "../../lib/types";

export function ResultCard({
  option,
  selected,
  onSelect,
}: {
  option: TripPlanOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const stepsId = useId();
  const now = Date.now();
  const wait = option.waitMinutes == null
    ? null
    : Math.max(0, Math.round(option.waitMinutes));
  const arriveTime = option.totalMinutesEstimate == null
    ? null
    : formatNyTime(new Date(now + option.totalMinutesEstimate * 60_000).toISOString());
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
  const scheduledHeader = wait === null && arriveTime === null;
  const departure = wait === null ? null : wait === 0
    ? "leaves now"
    : `leaves in ${wait} ${wait === 1 ? "minute" : "minutes"}`;
  const label = [
    option.routeShortName,
    arriveTime && `arrives ${wait === null ? "about " : ""}${arriveTime}`,
    departure,
    service.toLowerCase(),
  ].filter(Boolean).join(", ");

  return (
    <div role="listitem" class={`plan-result${selected ? " plan-result--selected" : ""}`}>
      <button
        type="button"
        class="plan-result__hit"
        onClick={onSelect}
        aria-label={label}
        aria-describedby={stepsId}
        aria-pressed={selected}
      >
        <span class="plan-result__head">
          <span class="plan-result__head-main">
            <RouteBadge route={option.routeShortName} />
            {arriveTime ? (
              <span class="plan-result__arrive">
                Arrive {wait === null ? "about " : ""}{arriveTime}
              </span>
            ) : scheduledHeader ? (
              <span class="plan-result__arrive">Scheduled</span>
            ) : null}
          </span>
          {wait === 0 ? (
            <span class="plan-result__now">Now</span>
          ) : wait !== null ? (
            <span class="plan-result__departure" aria-label={`${wait} ${wait === 1 ? "minute" : "minutes"}`}>
              <span class="plan-result__mins-big">{wait}</span>
              <span class="plan-result__detail">min</span>
            </span>
          ) : null}
        </span>

        <span class="plan-result__steps" id={stepsId}>
          <span class="plan-result__step">
            <IconWalk class="plan-result__step-icon" />
            <span>
              <span class="plan-result__stop">{titleCaseMtaLabel(option.boardStopName)}</span>
              <span class="plan-result__detail">Walk {option.walkToMinutes} min · board here</span>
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
            <span class="plan-result__detail">Walk {option.walkFromMinutes} min to destination</span>
          </span>
        </span>

        {!scheduledHeader || live || nextTimes.length > 0 ? (
          <span class={`plan-result__footer${live ? " plan-result__footer--live" : ""}`}>
            {service}{nextTimes.length ? ` · next ${nextTimes.join(", ")}` : ""}
          </span>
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
