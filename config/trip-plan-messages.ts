import { formatDistanceImperial } from "./distance-format.ts";
import type { Diagnosis } from "../shared/planner/types.ts";
import type { NearestScopedStop } from "./trip-planner.ts";

export type NoStopsNearbyEnd = "start" | "destination" | "both";

export type TripPlanNoRouteReason =
  | "not_running"
  | "no_stops_nearby"
  | "schedule_unavailable"
  | undefined;

export type MappedDiagnosis = {
  reason: TripPlanNoRouteReason;
  noStopsNearbyEnd: NoStopsNearbyEnd | undefined;
  nearestOriginStop: NearestScopedStop | null;
  nearestDestStop: NearestScopedStop | null;
  nextServiceAt: string | null;
};

function nearestFromDiagnosis(
  near: Diagnosis["nearestStart"],
): NearestScopedStop | null {
  if (!near) return null;
  return {
    stopId: near.stop.id,
    stopName: near.stop.name,
    lat: near.stop.lat,
    lon: near.stop.lon,
    distanceMeters: near.distance,
    walkMinutes: 0,
    routes: [],
  };
}

/** Map engine `diagnose` reasons onto the existing no-route copy. */
export function mapDiagnosis(
  diagnosis: Diagnosis | null,
  scheduleUnavailable: boolean,
): MappedDiagnosis {
  if (scheduleUnavailable) {
    return {
      reason: "schedule_unavailable",
      noStopsNearbyEnd: undefined,
      nearestOriginStop: null,
      nearestDestStop: null,
      nextServiceAt: null,
    };
  }
  if (!diagnosis) {
    return {
      reason: undefined,
      noStopsNearbyEnd: undefined,
      nearestOriginStop: null,
      nearestDestStop: null,
      nextServiceAt: null,
    };
  }
  const nearestOriginStop = nearestFromDiagnosis(diagnosis.nearestStart);
  const nearestDestStop = nearestFromDiagnosis(diagnosis.nearestEnd);
  if (diagnosis.reason === "no_stops_start") {
    return {
      reason: "no_stops_nearby",
      noStopsNearbyEnd: "start",
      nearestOriginStop,
      nearestDestStop,
      nextServiceAt: null,
    };
  }
  if (diagnosis.reason === "no_stops_end") {
    return {
      reason: "no_stops_nearby",
      noStopsNearbyEnd: "destination",
      nearestOriginStop,
      nearestDestStop,
      nextServiceAt: null,
    };
  }
  if (diagnosis.reason === "no_stops_both") {
    return {
      reason: "no_stops_nearby",
      noStopsNearbyEnd: "both",
      nearestOriginStop,
      nearestDestStop,
      nextServiceAt: null,
    };
  }
  if (diagnosis.reason === "not_running") {
    return {
      reason: "not_running",
      noStopsNearbyEnd: undefined,
      nearestOriginStop,
      nearestDestStop,
      nextServiceAt:
        diagnosis.nextServiceAt != null
          ? new Date(diagnosis.nextServiceAt).toISOString()
          : null,
    };
  }
  return {
    reason: undefined,
    noStopsNearbyEnd: undefined,
    nearestOriginStop,
    nearestDestStop,
    nextServiceAt: null,
  };
}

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
    parts.push(
      "SimBus doesn't cover the subway, local buses or the Staten Island Railway.",
    );
  }
  const text = parts.filter(Boolean).join(" ");
  return text || null;
}