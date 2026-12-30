import type { SiferryScheduleBundle } from "./siferry-schedule";

export type SiferryGeoAgency = {
  agencyId: string;
  stops: Record<string, { name: string; lat: number; lon: number }>;
  lines: Record<string, Array<[number, number]>>;
};

/** Ferry terminals and route polylines, kept off the bus `stops` map. */
export function siferryGeoPayload(
  schedule: SiferryScheduleBundle,
): Record<string, SiferryGeoAgency> {
  const stops: SiferryGeoAgency["stops"] = {};
  for (const terminal of schedule.terminals) {
    stops[terminal.stopId] = {
      name: terminal.name,
      lat: terminal.lat,
      lon: terminal.lon,
    };
  }
  const line =
    schedule.shapes.stgeorge ??
    schedule.shapes.whitehall ??
    Object.values(schedule.shapes)[0] ??
    [];
  return {
    [schedule.agencyId]: {
      agencyId: schedule.agencyId,
      stops,
      lines: {
        [schedule.route.routeId]: line,
      },
    },
  };
}
