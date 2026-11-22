import type { CommuteDirection } from "@config/favorites";

export function DirectionToggle({
  value,
  onChange,
}: {
  value: CommuteDirection;
  onChange: (next: CommuteDirection) => void;
}) {
  return (
    <div class="direction-toggle" role="group" aria-label="Commute direction">
      <button
        type="button"
        class={`direction-toggle-btn ${value === "to_city" ? "is-active" : ""}`}
        aria-pressed={value === "to_city"}
        onClick={() => onChange("to_city")}
      >
        To the city
      </button>
      <button
        type="button"
        class={`direction-toggle-btn ${value === "from_city" ? "is-active" : ""}`}
        aria-pressed={value === "from_city"}
        onClick={() => onChange("from_city")}
      >
        From the city
      </button>
    </div>
  );
}