import { describe, expect, it } from "vitest";
import {
  buildComboServiceFlags,
  comboAllowsPickup,
  comboServiceKey,
} from "../scripts/gtfs-stop-service.mjs";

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