import { describe, expect, it } from "vitest";
import { isInManhattan, nearMeLocationHint } from "../config/borough";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import {
  commuteDirectionForLocation,
  directionToggleMismatch,
  followLocation,
} from "../config/direction-location";

const SI = { lat: 40.6149, lon: -74.1345 };
const MANHATTAN = { lat: 40.741, lon: -73.989 };

describe("commuteDirectionForLocation", () => {
  it("uses To the city on Staten Island", () => {
    expect(commuteDirectionForLocation(SI.lat, SI.lon)).toBe("to_city");
  });

  it("uses From the city off island", () => {
    expect(commuteDirectionForLocation(MANHATTAN.lat, MANHATTAN.lon)).toBe(
      "from_city",
    );
  });
});

describe("followLocation", () => {
  const start = { travelDirectionFilter: "all", locationDirection: null } as const;

  it("shows both ways until a location is known", () => {
    expect(followLocation(start, null)).toEqual(start);
  });

  it("points off the island you are on", () => {
    expect(followLocation(start, SI).travelDirectionFilter).toBe("to_manhattan");
    expect(followLocation(start, MANHATTAN).travelDirectionFilter).toBe("to_staten_island");
  });

  it("keeps a tapped direction as GPS updates, until you cross over", () => {
    const tapped = { ...followLocation(start, SI), travelDirectionFilter: "all" } as const;
    expect(followLocation(tapped, SI).travelDirectionFilter).toBe("all");
    expect(followLocation(tapped, null).travelDirectionFilter).toBe("all");
    expect(followLocation(tapped, MANHATTAN).travelDirectionFilter).toBe("to_staten_island");
  });

  it("changes nothing between the islands", () => {
    const places = {
      bayRidge: { lat: 40.62, lon: -74.03 },
      downtownBrooklyn: { lat: 40.693, lon: -73.987 },
      longIslandCity: { lat: 40.747, lon: -73.945 },
      jerseyCity: { lat: 40.717, lon: -74.035 },
    };
    const onTheWay = followLocation(start, SI);
    for (const place of Object.values(places)) {
      expect(followLocation(start, place)).toEqual(start);
      expect(followLocation(onTheWay, place)).toEqual(onTheWay);
    }
  });

  it("knows Manhattan from the Battery to Inwood", () => {
    const places = {
      battery: { lat: 40.7033, lon: -74.0145 },
      worldTrade: { lat: 40.7118, lon: -74.0107 },
      eastVillage: { lat: 40.7265, lon: -73.9815 },
      unitedNations: { lat: 40.7489, lon: -73.968 },
      hudsonYards: { lat: 40.7539, lon: -74.002 },
      eastHarlem: { lat: 40.7957, lon: -73.9389 },
      inwood: { lat: 40.8677, lon: -73.9212 },
    };
    for (const place of Object.values(places)) {
      expect(followLocation(start, place).travelDirectionFilter).toBe("to_staten_island");
    }
  });

  it("every Manhattan pickup stop counts as Manhattan", () => {
    const missed = new Set<string>();
    for (const [route, dirs] of Object.entries(gtfsSchedule.routeDirectionBoardStops ?? {})) {
      if (!route.startsWith("SIM")) continue;
      for (const id of Object.values(dirs).flat()) {
        const stop = gtfsSchedule.stops?.[id];
        if (!stop || stop.lat < 40.7 || isInManhattan(stop.lat, stop.lon)) continue;
        missed.add(`${id} ${stop.name} ${stop.lat},${stop.lon}`);
      }
    }
    expect([...missed]).toEqual([]);
  });

  it("keeps a direction tapped before the first location", () => {
    const tapped = { ...start, travelDirectionFilter: "to_staten_island" } as const;
    expect(followLocation(tapped, SI).travelDirectionFilter).toBe("to_staten_island");
  });
});

describe("directionToggleMismatch", () => {
  it("warns when in the city with To the city on", () => {
    const m = directionToggleMismatch(
      "to_city",
      MANHATTAN.lat,
      MANHATTAN.lon,
    );
    expect(m?.suggestedDirection).toBe("from_city");
    expect(m?.message).toContain("in the city");
  });

  it("warns when on SI with From the city on", () => {
    const m = directionToggleMismatch("from_city", SI.lat, SI.lon);
    expect(m?.suggestedDirection).toBe("to_city");
    expect(m?.message).toContain("Staten Island");
  });

  it("returns null when direction matches location", () => {
    expect(
      directionToggleMismatch("to_city", SI.lat, SI.lon),
    ).toBeNull();
    expect(
      directionToggleMismatch("from_city", MANHATTAN.lat, MANHATTAN.lon),
    ).toBeNull();
  });

  it("matches Near me API hint direction (home pill is the only switch UI)", () => {
    const cases: Array<{
      direction: "to_city" | "from_city";
      lat: number;
      lon: number;
    }> = [
      { direction: "to_city", ...MANHATTAN },
      { direction: "from_city", ...SI },
    ];
    for (const row of cases) {
      const toggle = directionToggleMismatch(row.direction, row.lat, row.lon);
      const near = nearMeLocationHint(row.direction, row.lat, row.lon);
      expect(toggle).not.toBeNull();
      expect(near?.suggestedDirection).toBe(toggle?.suggestedDirection);
    }
  });
});