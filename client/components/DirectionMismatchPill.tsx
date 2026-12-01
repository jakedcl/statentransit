import type { CommuteDirection } from "@config/favorites";
import type { DirectionToggleMismatch } from "@config/direction-location";

export function DirectionMismatchPill({
  mismatch,
  onSwitch,
}: {
  mismatch: DirectionToggleMismatch;
  onSwitch: (next: CommuteDirection) => void;
}) {
  return (
    <button
      type="button"
      class="direction-mismatch-pill"
      onClick={() => onSwitch(mismatch.suggestedDirection)}
      aria-label={`${mismatch.message}. Switch to ${
        mismatch.suggestedDirection === "to_city"
          ? "To the city"
          : "From the city"
      }.`}
    >
      <span class="direction-mismatch-text">{mismatch.message}</span>
      <span class="direction-mismatch-action" aria-hidden="true">
        Switch →
      </span>
    </button>
  );
}