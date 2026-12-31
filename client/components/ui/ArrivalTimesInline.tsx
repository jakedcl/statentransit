import { useContext, useRef } from "preact/hooks";
import { useSlideOnChange } from "../../lib/motion";
import { ScheduleClock } from "../../lib/schedule-clock";
import { Fragment } from "preact";
import {
  formatInlineLiveMinutes,
  formatInlineScheduledTimes,
} from "../../lib/arrival-list-display";

/** The next bus large, the ones after it in a small line underneath. */
export function ArrivalTimesInline({
  minutesList,
  live = false,
}: {
  minutesList: Array<number | null>;
  /** The next bus is reporting its position, not just expected. */
  live?: boolean;
}) {
  const { text, ariaLabel } = formatInlineLiveMinutes(minutesList);
  const [next, ...later] = text.replace(/ min$/, "").split(", ");
  const number = useRef<HTMLSpanElement>(null);
  useSlideOnChange(number, next, { y: 8 });
  const known = /\d/.test(later.join(""));

  return (
    <span
      class={`arrival-time arrival-time--stacked${live ? " arrival-time--live" : ""}`}
      role="img"
      aria-label={ariaLabel}
    >
      <span class="arrival-time__next" aria-hidden="true">
        {live ? <span class="arrival-time__pulse" /> : null}
        <span class="arrival-time__number" ref={number}>{next}</span>
        {/\d/.test(next) ? <span class="arrival-time__unit">min</span> : null}
      </span>
      {known ? (
        <span class="arrival-time__later" aria-hidden="true">
          then {later.join(", ")} min
        </span>
      ) : null}
    </span>
  );
}

export function ScheduledTimesInline({
  aimedTimes,
}: {
  aimedTimes: Array<string | null>;
}) {
  const { ariaLabel, timeSegments } = formatInlineScheduledTimes(aimedTimes, useContext(ScheduleClock));
  return (
    <span class="arrival-scheduled" role="img" aria-label={ariaLabel}>
      <span aria-hidden="true">
        Scheduled{" "}
        {timeSegments.map((segment, index) => (
          <Fragment key={`${segment}-${index}`}>
            {index > 0 ? " " : null}
            <span class="arrival-scheduled__time">
              {segment}
              {index < timeSegments.length - 1 ? "," : null}
            </span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}
