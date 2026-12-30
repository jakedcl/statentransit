import { describe, expect, it } from "vitest";
import {
  filterNetworkStopFeatures,
  withDirectionDropOffs,
  withRouteDropOffs,
} from "../client/lib/map-travel-direction.ts";
import { isInRouteScope } from "../config/scope.ts";
import { stopIsDropOff } from "../config/stop-route-service.ts";
import type { NetworkMapData, NetworkMapLinesPayload } from "../client/lib/types.ts";
import { networkMapData } from "../src/gtfs/network-map-data.ts";
import { networkMapLinesData } from "../src/gtfs/network-map-lines-data.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";

const map = networkMapData as unknown as NetworkMapData;
const lines = networkMapLinesData as unknown as NetworkMapLinesPayload;
const geo = {
  stops: gtfsSchedule.stops,
  routeDirectionStops: gtfsSchedule.routeDirectionStops,
  routeDirectionBoardStops: gtfsSchedule.routeDirectionBoardStops,
  routeDirectionAlightStops: gtfsSchedule.routeDirectionAlightStops,
  routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns,
};

function stopKeys(filter: "all" | "to_manhattan" | "to_staten_island") {
  const boardable = filterNetworkStopFeatures(lines, map, filter, geo);
  return withDirectionDropOffs(boardable, map, geo, filter).features.map((f) => ({
    key: String(f.properties?.key ?? ""),
    dropOff: f.properties?.dropOff === 1,
  }));
}

function hasStop(
  rows: { key: string; dropOff: boolean }[],
  stopId: string,
): { key: string; dropOff: boolean } | undefined {
  return rows.find((row) => row.key.split("+").includes(stopId));
}

describe("direction drop-off stops", () => {
  it("keeps both ways on boarding stops, including Victory Blvd / Manor Rd", () => {
    const rows = stopKeys("all");
    expect(hasStop(rows, "200537")).toEqual({ key: "200537", dropOff: false });
    expect(hasStop(rows, "200586")).toBeUndefined();
  });

  it("shows the Staten Island drop-off curb only in to-Staten Island mode", () => {
    const toManhattan = stopKeys("to_manhattan");
    expect(hasStop(toManhattan, "200537")?.dropOff).toBe(false);
    expect(hasStop(toManhattan, "200586")).toBeUndefined();

    const toStaten = stopKeys("to_staten_island");
    expect(hasStop(toStaten, "200537")).toBeUndefined();
    expect(hasStop(toStaten, "200586")).toEqual({ key: "200586", dropOff: true });
  });

  it("shows Manhattan drop-offs in to-Manhattan mode and hides them in both", () => {
    const both = stopKeys("all");
    const toManhattan = stopKeys("to_manhattan");
    expect(hasStop(both, "400354")).toBeUndefined();
    expect(hasStop(toManhattan, "400354")).toEqual({ key: "400354", dropOff: true });
  });

  it("does not add a line's drop-offs while the map is showing both ways", () => {
    const boardable = filterNetworkStopFeatures(lines, map, "all", geo);
    const next = withRouteDropOffs(boardable, map, geo, "SIM3", "all");
    expect(next.features.map((f) => f.properties?.key)).toEqual(
      boardable.features.map((f) => f.properties?.key),
    );
  });

  it("treats a shared stop as a drop-off only in the direction that drops off there", () => {
    const at = (filter: "all" | "to_manhattan" | "to_staten_island") =>
      stopIsDropOff("200371", filter, geo, isInRouteScope);
    expect(at("to_staten_island")).toBe(true);
    expect(at("to_manhattan")).toBe(false);
    expect(at("all")).toBe(false);
  });

  it("draws every stop as a drop-off exactly when nobody can board there that way", () => {
    for (const filter of ["all", "to_manhattan", "to_staten_island"] as const) {
      const wrong = stopKeys(filter).filter(
        (row) =>
          row.dropOff !==
          row.key.split("+").every((id) => stopIsDropOff(id, filter, geo, isInRouteScope)),
      );
      expect(wrong).toEqual([]);
    }
    expect(stopKeys("all").some((row) => row.dropOff)).toBe(false);
  });
});
