import { occupancyLevel } from "../lib/occupancy";
import type { StopArrival } from "../lib/types";

export function OccupancyMeter({ occupancy }: { occupancy: StopArrival["occupancy"] }) {
  const { level, label } = occupancyLevel(occupancy);
  if (level === "unknown" || !label) return null;

  const filled = level === "lots" ? 1 : level === "some" ? 2 : 3;

  return (
    <div class="occ" aria-label={label}>
      <div class="occ-dots" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            class={`occ-dot ${i <= filled ? `occ-dot--${level}` : "occ-dot--empty"}`}
          />
        ))}
      </div>
      <span class="occ-label">{label}</span>
    </div>
  );
}