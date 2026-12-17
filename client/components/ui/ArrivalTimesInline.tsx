import {
  formatInlineLiveMinutes,
  formatInlineScheduledTimes,
} from "../../lib/arrival-list-display";

export function ArrivalTimesInline({
  minutesList,
}: {
  minutesList: Array<number | null>;
}) {
  const { text, ariaLabel, hasUnit } = formatInlineLiveMinutes(minutesList);
  const numbers = hasUnit ? text.replace(/ min$/, "") : text;

  return (
    <span class="arrival-time" role="img" aria-label={ariaLabel}>
      <span class="arrival-time__number arrival-time__number--inline" aria-hidden="true">
        {numbers}
      </span>
      {hasUnit ? (
        <span class="arrival-time__unit" aria-hidden="true">
          min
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
  const { ariaLabel, timeSegments } = formatInlineScheduledTimes(aimedTimes);
  return (
    <span class="arrival-scheduled" role="img" aria-label={ariaLabel}>
      <span class="arrival-scheduled__lead" aria-hidden="true">
        Scheduled{" "}
      </span>
      <span class="arrival-scheduled__times" aria-hidden="true">
        {timeSegments.map((segment, index) => (
          <span class="arrival-scheduled__time" key={`${segment}-${index}`}>
            {segment}
            {index < timeSegments.length - 1 ? "," : null}
          </span>
        ))}
      </span>
    </span>
  );
}