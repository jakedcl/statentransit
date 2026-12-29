import { describe, expect, it } from "vitest";
import {
  buildComboServiceFlags,
  comboAllowsPickup,
  comboServiceKey,
  dropHomeboundIslandPickups,
} from "../scripts/gtfs-stop-service.mjs";
import { isOnStatenIsland } from "../config/borough.ts";
import { semanticDirectionForRouteGtfs } from "../config/route-travel-semantic.ts";
import { gtfsSchedule } from "../src/gtfs/schedule-data.ts";

describe("GTFS stop+route+direction service flags", () => {
  const norm = (id: string) => id.replace(/^0+/, "") || id;
  const tripMeta = new Map([
    [
      "t1",
      { routeShortName: "SIM33C", directionId: 1 },
    ],
    [
      "t2",
      { routeShortName: "SIM33C", directionId: 1 },
    ],
  ]);
  const tripIds = new Set(["t1", "t2"]);

  it("treats a combo as boardable when any trip allows pickup", () => {
    const stopTimes = [
      {
        trip_id: "t1",
        stop_id: "203559",
        pickup_type: "1",
        drop_off_type: "0",
      },
      {
        trip_id: "t2",
        stop_id: "203559",
        pickup_type: "0",
        drop_off_type: "0",
      },
    ];
    const { pickupByCombo } = buildComboServiceFlags(
      stopTimes,
      tripIds,
      tripMeta,
      norm,
    );
    expect(
      comboAllowsPickup(pickupByCombo, "203559", "SIM33C", 1),
    ).toBe(true);
    expect(comboServiceKey("203559", "SIM33C", 1)).toBe("203559:SIM33C:1");
  });

  it("marks drop-off-only when every trip forbids pickup", () => {
    const stopTimes = [
      {
        trip_id: "t1",
        stop_id: "200400",
        pickup_type: "1",
        drop_off_type: "0",
      },
    ];
    const meta = new Map([["t1", { routeShortName: "SIM33", directionId: 1 }]]);
    const { pickupByCombo } = buildComboServiceFlags(
      stopTimes,
      new Set(["t1"]),
      meta,
      norm,
    );
    expect(
      comboAllowsPickup(pickupByCombo, "200400", "SIM33", 1),
    ).toBe(false);
  });
});

describe("homebound Staten Island pickups", () => {
  const isIslandStop = (id: string) => id.startsWith("2");

  it("drops island stops from a direction that ends on the island", () => {
    const patterns = [{ stopIds: ["404201", "203766", "203559", "200008"] }];
    expect(
      dropHomeboundIslandPickups(["404201", "203559"], patterns, isIslandStop),
    ).toEqual(["404201"]);
  });

  it("leaves the Manhattan-bound direction alone", () => {
    const patterns = [{ stopIds: ["203612", "203613", "404201"] }];
    expect(
      dropHomeboundIslandPickups(["203612", "203613"], patterns, isIslandStop),
    ).toEqual(["203612", "203613"]);
  });

  it("committed schedule has no homebound boarding on Staten Island", () => {
    const wrong: string[] = [];
    for (const [route, dirs] of Object.entries(
      gtfsSchedule.routeDirectionBoardStops ?? {},
    )) {
      for (const d of [0, 1] as const) {
        if (semanticDirectionForRouteGtfs(gtfsSchedule, route, d) !== 1) continue;
        for (const id of dirs[String(d)] ?? []) {
          const stop = gtfsSchedule.stops?.[id];
          if (stop && isOnStatenIsland(stop.lat, stop.lon)) {
            wrong.push(`${route}:${d}:${id}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    // Still a drop-off stop, so trips can end there.
    expect(gtfsSchedule.routeDirectionAlightStops?.SIM33C?.["1"]).toContain("203559");
  });
});
