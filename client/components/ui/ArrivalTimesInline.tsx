import { formatInlineLiveMinutes, formatInlineScheduledTimes } from "../../lib/arrival-list-display";

export function ArrivalTimesInline({
  minutesList,
}: {
  minutesList: Array<number | null>;
}) {
  const { text, ariaLabel } = formatInlineLiveMinutes(minutesList);
  const hasUnit = minutesList.some((m) => m !== null && m > 0);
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
  const { text, ariaLabel } = formatInlineScheduledTimes(aimedTimes);
  return (
    <span class="arrival-scheduled" role="img" aria-label={ariaLabel}>
      {text}
    </span>
  );
}