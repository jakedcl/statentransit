import { arrivalMinute } from "../../lib/format";

export function ArrivalTime({ minutes }: { minutes: number | null }) {
  const { value, hasUnit, isNow, ariaLabel } = arrivalMinute(minutes);
  return (
    <span
      class={`arrival-time${isNow ? " arrival-time--now" : ""}`}
      role="img"
      aria-label={ariaLabel}
    >
      <span class="arrival-time__number" aria-hidden="true">{value}</span>
      {hasUnit ? <span class="arrival-time__unit" aria-hidden="true">min</span> : null}
    </span>
  );
}
