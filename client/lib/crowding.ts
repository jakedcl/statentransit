import type { StopArrival } from "./types";
import { occupancyLevel } from "./occupancy";

export type CrowdingBadge = "Full" | "Standing room";

export function crowdingBadge(
  occupancy: StopArrival["occupancy"],
): CrowdingBadge | null {
  const { level } = occupancyLevel(occupancy);
  if (level !== "packed") return null;

  const load = (
    occupancy?.loadFactor ??
    occupancy?.summary ??
    ""
  ).toLowerCase();
  if (load.includes("standing")) return "Standing room";
  return "Full";
}