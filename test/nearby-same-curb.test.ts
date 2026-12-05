import { describe, expect, it } from "vitest";
import {
  combinedCurbName,
  curbMembersForStop,
  findNearbySimStops,
  listSameCurbMergeGroups,
  mergeSameCurbStops,
  primaryStreetKey,
} from "../config/nearby-sim-stops";
import type { NearbySimStopRow } from "../config/nearby-sim-stops";
import gtfs from "../src/data/gtfs-schedule.json";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const bundle = gtfs as unknown as GtfsScheduleBundle;

function row(
  partial: Partial<NearbySimStopRow> & Pick<NearbySimStopRow, "stopId" | "name" | "lat" | "lon">,
): NearbySimStopRow {
  return {
    walkMinutes: 3,
    distanceMeters: 0,
    directionLabel: "To Staten Island",
    ...partial,
  };
}

describe("primaryStreetKey", () => {
  it("uses the text before the slash, normalized", () => {
    expect(primaryStreetKey("BROADWAY/WORTH ST")).toBe("BROADWAY");
    expect(primaryStreetKey("gowanus py/6 av(NB)")).toBe("GOWANUS PY");
    expect(primaryStreetKey("Gowanus Exp./6 Av (N.B.)")).toBe("GOWANUS EXP.");
  });
});

describe("combinedCurbName", () => {
  it("keeps the name when every member matches", () => {
    expect(
      combinedCurbName([
        { name: "BROADWAY/BARCLAY ST", lat: 40.71233, lon: -74.007961 },
        { name: "BROADWAY/BARCLAY ST", lat: 40.712076, lon: -74.008112 },
      ]),
    ).toBe("BROADWAY/BARCLAY ST");
  });

  it("joins distinct cross streets in order along the street", () => {
    expect(
      combinedCurbName([
        { name: "BROADWAY/THOMAS ST", lat: 40.715831, lon: -74.004952 },
        { name: "BROADWAY/WORTH ST", lat: 40.716082, lon: -74.004731 },
        { name: "BROADWAY/THOMAS ST", lat: 40.716, lon: -74.004771 },
      ]),
    ).toBe("BROADWAY/WORTH & THOMAS ST");
  });
});

describe("mergeSameCurbStops", () => {
  it("does not merge opposite GTFS directions even when close and on the same street", () => {
    const pearl = mergeSameCurbStops(
      [
        row({
          stopId: "403590",
          name: "PEARL ST/FULTON ST",
          lat: 40.708,
          lon: -74.004,
        }),
        row({
          stopId: "404850",
          name: "PEARL ST/FULTON ST",
          lat: 40.7081,
          lon: -74.0041,
        }),
      ],
      {
        directionsByStopId: new Map([
          ["403590", new Set([1])],
          ["404850", new Set([0])],
        ]),
      },
    );
    expect(pearl).toHaveLength(2);
  });

  it("does not merge different primary streets", () => {
    const corner = mergeSameCurbStops(
      [
        row({
          stopId: "201357",
          name: "BRADLEY AV/NORTH GANNON AV",
          lat: 40.612,
          lon: -74.14,
        }),
        row({
          stopId: "203559",
          name: "NORTH GANNON AV/BRADLEY AV",
          lat: 40.6121,
          lon: -74.1402,
        }),
      ],
      {
        directionsByStopId: new Map([
          ["201357", new Set([1])],
          ["203559", new Set([1])],
        ]),
      },
    );
    expect(corner).toHaveLength(2);
  });
});

describe("nearby same-curb merge", () => {
  it("folds Broadway/Thomas St ids into one Worth & Thomas card", () => {
    const { stops } = findNearbySimStops(bundle, 40.7166, -74.0056);
    const card = stops.find((s) => s.stopId === "404208");
    expect(card?.name).toBe("BROADWAY/WORTH & THOMAS ST");
    expect(card?.mergedStopIds).toEqual(expect.arrayContaining(["905216", "400163"]));
    expect(card?.memberStops?.map((m) => m.stopId)).toEqual(
      expect.arrayContaining(["404208", "905216", "400163"]),
    );
    expect(stops.some((s) => s.stopId === "905216" || s.stopId === "400163")).toBe(
      false,
    );
    expect(card?.walkMinutes).toBe(3);
  });

  it("does not merge Church St/Worth St (different street, other direction) into Broadway", () => {
    const { stops } = findNearbySimStops(bundle, 40.7166, -74.0056);
    expect(stops.some((s) => s.stopId === "405024")).toBe(true);
    const broadway = stops.find((s) => s.stopId === "404208");
    expect(broadway?.mergedStopIds ?? []).not.toContain("405024");
  });
});

describe("listSameCurbMergeGroups", () => {
  it("includes the Broadway Worth/Thomas group and flags numbered cross streets", () => {
    const { groups } = listSameCurbMergeGroups(bundle);
    const worth = groups.find((g) =>
      g.stopIds.includes("404208") && g.stopIds.includes("400163"),
    );
    expect(worth?.directionLabel).toBe("To Staten Island");
    expect(worth?.mergedName).toBe("BROADWAY/WORTH & THOMAS ST");
    expect(worth?.flagged).toBe(false);

    const madison = groups.find((g) => g.stopIds.includes("400359"));
    expect(madison?.flagged).toBe(true);
    expect(madison?.flagReason).toMatch(/numbered cross streets/i);
  });
});

describe("curbMembersForStop", () => {
  it("returns every id at Broadway/Thomas St, including the searched one", () => {
    const members = curbMembersForStop(bundle, "905216");
    expect(members.map((m) => m.stopId).sort()).toEqual(
      ["400163", "404208", "905216"].sort(),
    );
    expect(members.some((m) => m.name === "BROADWAY/THOMAS ST")).toBe(true);
    expect(members.some((m) => m.name === "BROADWAY/WORTH ST")).toBe(true);
  });
});
