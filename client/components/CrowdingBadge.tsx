import type { StopArrival } from "../lib/types";
import { crowdingBadge } from "../lib/crowding";

export function CrowdingBadge({
  occupancy,
  compact,
}: {
  occupancy: StopArrival["occupancy"];
  compact?: boolean;
}) {
  const label = crowdingBadge(occupancy);
  if (!label) return null;
  return (
    <span class={`crowding-badge ${compact ? "crowding-badge--compact" : ""}`}>
      {label}
    </span>
  );
}