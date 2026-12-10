import { gtfsSchedule } from "./schedule-data.ts";

/** Best-effort destination label for a scheduled trip (terminal stop name). */
export function destinationNameForRouteDirection(
  routeShortName: string,
  directionId: 0 | 1,
): string {
  const patterns =
    gtfsSchedule.routeDirectionPatterns?.[routeShortName]?.[String(directionId)] ??
    gtfsSchedule.routeDirectionPatterns?.[routeShortName]?.[directionId as unknown as string];
  const stopIds = patterns?.[0]?.stopIds;
  if (!stopIds?.length) return routeShortName;
  const terminalId = stopIds[stopIds.length - 1]!;
  return gtfsSchedule.stops?.[terminalId]?.name ?? routeShortName;
}