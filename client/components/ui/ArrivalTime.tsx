import { useRef } from "preact/hooks";
import { arrivalMinute } from "../../lib/format";
import { useSlideOnChange } from "../../lib/motion";

export function ArrivalTime({ minutes }: { minutes: number | null }) {
  const { value, hasUnit, isNow, ariaLabel } = arrivalMinute(minutes);
  const number = useRef<HTMLSpanElement>(null);
  useSlideOnChange(number, value, { y: 8 });
  return (
    <span
      class={`arrival-time${isNow ? " arrival-time--now" : ""}`}
      role="img"
      aria-label={ariaLabel}
    >
      <span class="arrival-time__number" ref={number} aria-hidden="true">{value}</span>
      {hasUnit ? <span class="arrival-time__unit" aria-hidden="true">min</span> : null}
    </span>
  );
}
