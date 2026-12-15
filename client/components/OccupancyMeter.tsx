import { occupancyLevel, shouldShowOccupancy } from "../lib/occupancy";
import type { StopArrival } from "../lib/types";

export function OccupancyMeter({
  occupancy,
  compact,
}: {
  occupancy: StopArrival["occupancy"];
  compact?: boolean;
}) {
  if (!shouldShowOccupancy(occupancy)) return null;

  const { level, label } = occupancyLevel(occupancy);
  if (level === "unknown") {
    return (
      <div class={`occ occ--unknown ${compact ? "occ--compact" : ""}`}>
        <span class="occ-label">{label}</span>
      </div>
    );
  }

  const filled = level === "lots" ? 1 : level === "some" ? 2 : 3;

  return (
    <div
      class={`occ ${compact ? "occ--compact" : ""}`}
      aria-label={label}
    >
      <div class="occ-dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            class={`occ-dot ${i <= filled ? `occ-dot--${level}` : "occ-dot--empty"}`}
          />
        ))}
      </div>
      {compact ? null : <span class="occ-label">{label}</span>}
    </div>
  );
}