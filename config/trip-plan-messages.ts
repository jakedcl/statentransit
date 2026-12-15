import { formatDistanceImperial } from "./distance-format.ts";
import type { NearestScopedStop } from "./trip-planner.ts";

export type TripPlanNoRouteReason =
  | "not_running"
  | "no_stops_nearby"
  | "schedule_unavailable"
  | undefined;

export function tripPlanNoRouteDetail(
  reason: TripPlanNoRouteReason,
  nearest: NearestScopedStop | null | undefined,
  nextServiceLine: string | null,
): string | null {
  const parts: string[] = [];
  if (reason === "not_running") {
    parts.push("No SIM express is running on this trip right now.");
    if (nextServiceLine) parts.push(nextServiceLine);
  } else if (reason === "no_stops_nearby") {
    parts.push("No SIM stop is within walking distance of this destination.");
    if (nearest) {
      parts.push(
        `Nearest SIM stop: ${nearest.stopName} (${formatDistanceImperial(nearest.distanceMeters)} away).`,
      );
    }
  } else if (reason === "schedule_unavailable") {
    parts.push("Trip times are unavailable right now. Try again in a few minutes.");
  } else {
    parts.push("This trip is not served by one direct SIM express route.");
  }
  const text = parts.filter(Boolean).join(" ");
  return text || null;
}