import type { NycFerryScheduleBundle } from "./nyc-ferry-schedule";

export type NycFerryGeoStop = {
  name: string;
  lat: number;
  lon: number;
  routeIds: string[];
};

export type NycFerryGeoAgency = {
  agencyId: string;
  stops: Record<string, NycFerryGeoStop>;
  lines: Record<string, Array<[number, number]>>;
};

function routeIdsByLocalStop(schedule: NycFerryScheduleBundle): Map<string, string[]> {
  const byStop = new Map<string, Set<string>>();
  for (const stops of Object.values(schedule.departures)) {
    for (const [localStopId, rows] of Object.entries(stops)) {
      let set = byStop.get(localStopId);
      if (!set) {
        set = new Set();
        byStop.set(localStopId, set);
      }
      for (const row of rows) {
        if (row.routeId) set.add(row.routeId);
      }
    }
  }
  return new Map(
    [...byStop.entries()].map(([stopId, routes]) => [stopId, [...routes].sort()]),
  );
}

/** NYC Ferry landings and route polylines, kept off the bus `stops` map. */
export function nycferryGeoPayload(
  schedule: NycFerryScheduleBundle,
): Record<string, NycFerryGeoAgency> {
  const routesAt = routeIdsByLocalStop(schedule);
  const stops: NycFerryGeoAgency["stops"] = {};
  for (const terminal of schedule.terminals) {
    stops[terminal.stopId] = {
      name: terminal.name,
      lat: terminal.lat,
      lon: terminal.lon,
      routeIds: routesAt.get(terminal.localStopId) ?? [],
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
