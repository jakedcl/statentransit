import { formatMinutes } from "../../lib/format";

export function ArrivalTime({ minutes }: { minutes: number | null }) {
  const value = formatMinutes(minutes);
  const hasUnit = minutes !== null && minutes > 0;
  const isNow = minutes !== null && minutes <= 0;
  return (
    <span
      class={`arrival-time${isNow ? " arrival-time--now" : ""}`}
      role="img"
      aria-label={hasUnit ? `${value} ${minutes === 1 ? "minute" : "minutes"}` : minutes === null ? "Time unavailable" : value}
    >
      <span class="arrival-time__number" aria-hidden="true">{value}</span>
      {hasUnit ? <span class="arrival-time__unit" aria-hidden="true">min</span> : null}
    </span>
  );
}
