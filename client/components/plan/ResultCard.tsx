import { IconBus, IconWalk } from "../ui/Icons";
import { RouteBadge } from "../ui/RouteBadge";
import { formatMinutes, formatNyTime } from "../../lib/format";
import { titleCaseMtaLabel } from "../../lib/mta-label";
import type { TripPlanOption } from "../../lib/types";

function arriveLabel(totalMinutes: number | null): string {
  if (totalMinutes == null) return "Arrive time unknown";
  const when = new Date(Date.now() + totalMinutes * 60_000);
  return `Arrive ${formatNyTime(when.toISOString())}`;
}

function liveFooter(opt: TripPlanOption): string {
  const first = opt.nextArrivals[0];
  if (first?.minutesAway != null) {
    const wait =
      opt.waitMinutes != null
        ? formatMinutes(Math.round(opt.waitMinutes))
        : formatMinutes(first.minutesAway);
    const dest = first.destinationName
      ? titleCaseMtaLabel(first.destinationName)
      : null;
    return dest ? `Live · Bus in ${wait} · ${dest}` : `Live · Bus in ${wait}`;
  }
  if (opt.waitMinutes != null) {
    return `Live · Bus in ${formatMinutes(Math.round(opt.waitMinutes))}`;
  }
  return "Live · Check board when you arrive";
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
  return (
    <article
      class={`plan-result${selected ? " plan-result--selected" : ""}`}
    >
      <button
        type="button"
        class="plan-result__hit"
        onClick={onSelect}
        aria-pressed={selected}
      >
        <div class="plan-result__head">
          <RouteBadge route={option.routeShortName} />
          <span class="plan-result__arrive">
            {arriveLabel(option.totalMinutesEstimate)}
          </span>
        </div>
        <ol class="plan-result__steps" aria-label="Trip steps">
          <li class="plan-result__step">
            <IconWalk class="plan-result__step-icon" />
            <span>
              Walk {option.walkToMinutes} min to{" "}
              {titleCaseMtaLabel(option.boardStopName)}
            </span>
          </li>
          <li class="plan-result__step">
            <IconBus class="plan-result__step-icon" />
            <span>
              Ride {option.routeShortName}
              {option.stopCount != null
                ? ` · ${option.stopCount} stops`
                : ""}
              {option.rideMinutesEstimate > 0
                ? ` · ~${Math.round(option.rideMinutesEstimate)} min`
                : ""}
            </span>
          </li>
          <li class="plan-result__step">
            <IconWalk class="plan-result__step-icon" />
            <span>
              Walk {option.walkFromMinutes} min to destination
            </span>
          </li>
        </ol>
        <p class="plan-result__live">{liveFooter(option)}</p>
      </button>
    </article>
  );
}