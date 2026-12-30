import type { NycFerryScheduleBundle } from "./nyc-ferry-schedule";

export type NycFerryGeoAgency = {
  agencyId: string;
  stops: Record<string, { name: string; lat: number; lon: number }>;
  lines: Record<string, Array<[number, number]>>;
};

/** NYC Ferry landings and route polylines, kept off the bus `stops` map. */
export function nycferryGeoPayload(
  schedule: NycFerryScheduleBundle,
): Record<string, NycFerryGeoAgency> {
  const stops: NycFerryGeoAgency["stops"] = {};
  for (const terminal of schedule.terminals) {
    stops[terminal.stopId] = {
      name: terminal.name,
      lat: terminal.lat,
      lon: terminal.lon,
    };
  }
  const lines: NycFerryGeoAgency["lines"] = {};
  for (const route of schedule.routes) {
    const shapeId = schedule.routeShapes[route.routeId];
    const line = (shapeId && schedule.shapes[shapeId]) || [];
    lines[route.routeId] = line;
  }
  return {
    [schedule.agencyId]: {
      agencyId: schedule.agencyId,
      stops,
      lines,
    },
  };
}
