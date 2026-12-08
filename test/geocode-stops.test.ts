import { describe, expect, it } from "vitest";
import { autocompleteStops } from "../config/stop-autocomplete";
import { isInRouteScope } from "../config/scope";
import { gtfsSchedule } from "../src/gtfs/schedule-data";

function routesServingStop(stopId: string): string[] {
  const found = new Set<string>();
  const byRoute = gtfsSchedule.routeDirectionStops ?? {};
  for (const [shortName, dirs] of Object.entries(byRoute)) {
    for (const ids of Object.values(dirs)) {
      if (ids.includes(stopId)) found.add(shortName);
    }
  }
  return [...found].filter(isInRouteScope).sort();
}

describe("stop search (GTFS autocomplete)", () => {
  it("returns Cortlandt Broadway with SIM4 and SIM4C", () => {
    const hits = autocompleteStops(gtfsSchedule.stops ?? {}, "cortlandt", 20);
    const row = hits.find((h) => h.stopId === "404240");
    expect(row?.name).toMatch(/CORTLANDT/i);
    expect(routesServingStop(row!.stopId)).toEqual(
      expect.arrayContaining(["SIM4", "SIM4C"]),
    );
  });
});