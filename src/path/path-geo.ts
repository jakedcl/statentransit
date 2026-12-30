import type { PathScheduleBundle } from "./path-schedule";

export type PathGeoAgency = {
  agencyId: string;
  stops: Record<string, { name: string; lat: number; lon: number }>;
  lines: Record<string, Array<[number, number]>>;
};

/** PATH stations and route polylines, kept off the bus `stops` map. */
export function pathGeoPayload(
  schedule: PathScheduleBundle,
): Record<string, PathGeoAgency> {
  const stops: PathGeoAgency["stops"] = {};
  for (const station of schedule.stations) {
    stops[station.stopId] = {
      name: station.name,
      lat: station.lat,
      lon: station.lon,
    };
  }
  return {
    [schedule.agencyId]: {
      agencyId: schedule.agencyId,
      stops,
      lines: schedule.lines,
    },
  };
}
