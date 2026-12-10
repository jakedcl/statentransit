import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "../../config/route-travel-semantic.ts";
import {
  gtfsDirectionIdForTravelFilter,
  type TravelDirectionFilter,
} from "../../config/travel-direction-filter.ts";
import { SERVICE_WINDOW_MINUTES } from "../../config/service-window.ts";
import { activeRoutesSoon, type Timetable } from "./timetable.ts";

export function activeRoutesSoonForTravelFilter(
  timetable: Timetable,
  source: RouteTravelSemanticSource,
  filter: TravelDirectionFilter,
  now: Date,
  windowMin = SERVICE_WINDOW_MINUTES,
  graceMin = 5,
): string[] {
  if (filter === "all") {
    return activeRoutesSoon(timetable, now, windowMin, graceMin);
  }
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) {
    return activeRoutesSoon(timetable, now, windowMin, graceMin);
  }
  return activeRoutesSoon(
    timetable,
    now,
    windowMin,
    graceMin,
    (route, gtfsDirectionId) =>
      semanticDirectionForRouteGtfs(source, route, gtfsDirectionId) === wanted,
  );
}