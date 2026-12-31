import {
  semanticDirectionForRouteGtfs,
  type RouteTravelSemanticSource,
} from "../../config/route-travel-semantic.ts";
import {
  gtfsDirectionIdForTravelFilter,
  type TravelDirectionFilter,
} from "../../config/travel-direction-filter.ts";
import { SERVICE_WINDOW_MINUTES } from "../../config/service-window.ts";
import { activeServiceSoon, type Timetable } from "./timetable.ts";

export function activeServiceForTravelFilter(
  timetable: Timetable,
  source: RouteTravelSemanticSource,
  filter: TravelDirectionFilter,
  now: Date,
  windowMin = SERVICE_WINDOW_MINUTES,
  graceMin = 5,
) {
  const wanted = gtfsDirectionIdForTravelFilter(filter);
  if (wanted === null) return activeServiceSoon(timetable, now, windowMin, graceMin);
  return activeServiceSoon(
    timetable,
    now,
    windowMin,
    graceMin,
    (route, gtfsDirectionId) =>
      semanticDirectionForRouteGtfs(source, route, gtfsDirectionId) === wanted,
  );
}

export function activeRoutesSoonForTravelFilter(
  ...args: Parameters<typeof activeServiceForTravelFilter>
): string[] {
  return activeServiceForTravelFilter(...args).routes;
}