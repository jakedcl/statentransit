import { describe, expect, it } from "vitest";
import { findNearbySimStops } from "../config/nearby-sim-stops";
import gtfs from "../src/data/gtfs-schedule.json";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

describe("nearby same-curb merge", () => {
  it("folds Broadway/Thomas St ids into the Broadway/Worth St card", () => {
    const { stops } = findNearbySimStops(gtfs as unknown as GtfsScheduleBundle, 40.7166, -74.0056);
    const worth = stops.find((s) => s.stopId === "404208");
    expect(worth?.mergedStopIds).toEqual(expect.arrayContaining(["905216", "400163"]));
    expect(stops.some((s) => s.stopId === "905216" || s.stopId === "400163")).toBe(false);
  });
});
