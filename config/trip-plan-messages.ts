import { formatDistanceImperial } from "./distance-format.ts";
import type { NearestScopedStop, NoStopsNearbyEnd } from "./trip-planner.ts";

export type TripPlanNoRouteReason =
  | "not_running"
  | "no_stops_nearby"
  | "schedule_unavailable"
  | undefined;

function noStopsNearbyLead(whichEnd: NoStopsNearbyEnd | undefined): string {
  if (whichEnd === "start") {
    return "No SIM stop is within walking distance of where you’re starting.";
  }
  if (whichEnd === "both") {
    return "No SIM stop is within walking distance of your start or destination.";
  }
  return "No SIM stop is within walking distance of this destination.";
}

function nearestStopSentence(
  label: string,
  nearest: NearestScopedStop | null | undefined,
): string | null {
  if (!nearest) return null;
  return `${label}: ${nearest.stopName} (${formatDistanceImperial(nearest.distanceMeters)} away).`;
}

export function tripPlanNoRouteDetail(
  reason: TripPlanNoRouteReason,
  whichEnd: NoStopsNearbyEnd | undefined,
  nearestAtStart: NearestScopedStop | null | undefined,
  nearestAtDestination: NearestScopedStop | null | undefined,
  nextServiceLine: string | null,
): string | null {
  const parts: string[] = [];
  if (reason === "not_running") {
    parts.push("No SIM express is running on this trip right now.");
    if (nextServiceLine) parts.push(nextServiceLine);
  } else if (reason === "no_stops_nearby") {
    parts.push(noStopsNearbyLead(whichEnd));
    if (whichEnd === "start" || whichEnd === "both") {
      const line = nearestStopSentence("Nearest SIM stop from your start", nearestAtStart);
      if (line) parts.push(line);
    }
    if (whichEnd === "destination" || whichEnd === "both") {
      const line = nearestStopSentence(
        "Nearest SIM stop at the destination",
        nearestAtDestination,
      );
      if (line) parts.push(line);
    }
  } else if (reason === "schedule_unavailable") {
    parts.push("Trip times are unavailable right now. Try again in a few minutes.");
  } else {
    parts.push("This trip is not served by one direct SIM express route.");
  }
  const text = parts.filter(Boolean).join(" ");
  return text || null;
}