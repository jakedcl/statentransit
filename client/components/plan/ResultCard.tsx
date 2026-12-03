import { IconBus, IconWalk } from "../ui/Icons";
import { RouteBadge } from "../ui/RouteBadge";
import { formatMinutesWithUnit, formatNyTime } from "../../lib/format";
import type { TripPlanOption } from "../../lib/types";
import type { StopArrival } from "../../lib/types";

function arriveLabel(totalMinutes: number | null): string {
  if (totalMinutes == null) return "Arrive time unknown";
  const when = new Date(Date.now() + totalMinutes * 60_000);
  return `Arrive ${formatNyTime(when.toISOString())}`;
}

function etaMinutes(option: TripPlanOption): number | null {
  if (option.totalMinutesEstimate != null) {
    return Math.round(option.totalMinutesEstimate);
  }
  const w = option.waitMinutes;
  if (w != null) return Math.round(w);
  const first = option.nextArrivals[0]?.minutesAway;
  return first != null ? Math.round(first) : null;
}

function arrivalTime(a: StopArrival): string | null {
  if (a.expectedArrivalTime) return formatNyTime(a.expectedArrivalTime);
  if (a.minutesAway != null) {
    return formatNyTime(
      new Date(Date.now() + a.minutesAway * 60_000).toISOString(),
    );
  }
  return null;
}

function liveFooter(option: TripPlanOption): string {
  const times = option.nextArrivals
    .slice(0, 2)
    .map(arrivalTime)
    .filter((t): t is string => Boolean(t));
  if (!times.length) return "Live · Check board when you arrive";
  return `Live · next ${times.join(", ")}`;
}

export function ResultCard({
  option,
  selected,
  onSelect,
}: {
  option: TripPlanOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const mins = etaMinutes(option);
  const rideMin =
    option.rideMinutesEstimate > 0
      ? Math.round(option.rideMinutesEstimate)
      : null;

  return (
    <article class={`plan-result${selected ? " plan-result--selected" : ""}`}>
      <button
        type="button"
        class="plan-result__hit"
        onClick={onSelect}
        aria-pressed={selected}
      >
        <div class="plan-result__head">
          <div class="plan-result__head-main">
            <RouteBadge route={option.routeShortName} />
            <span class="plan-result__arrive">
              {arriveLabel(option.totalMinutesEstimate)}
            </span>
          </div>
          {mins != null ? (
            <span class="plan-result__mins-big" aria-label={mins > 0 ? `${mins} ${mins === 1 ? "minute" : "minutes"}` : "Now"}>
              {formatMinutesWithUnit(mins)}
            </span>
          ) : null}
        </div>
        <ol class="plan-result__steps" aria-label="Trip steps">
          <li class="plan-result__step">
            <IconWalk class="plan-result__step-icon" />
            <span>Walk {option.walkToMinutes} min · board here</span>
          </li>
          <li class="plan-result__step">
            <IconBus class="plan-result__step-icon" />
            <span>
              Ride {rideMin != null ? `${rideMin} min` : option.routeShortName} ·
              get off here
            </span>
          </li>
          <li class="plan-result__step">
            <IconWalk class="plan-result__step-icon" />
            <span>Walk {option.walkFromMinutes} min to destination</span>
          </li>
        </ol>
        <p class="plan-result__live">{liveFooter(option)}</p>
      </button>
    </article>
  );
}