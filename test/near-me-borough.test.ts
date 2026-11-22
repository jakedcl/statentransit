import { describe, expect, it } from "vitest";
import {
  isOnStatenIsland,
  nearMeLocationHint,
  stopEligibleForNearMe,
} from "../config/borough";
import {
  findNearestStopForRoute,
  findNearestStopsForRoutes,
} from "../src/gtfs/near-stops";
import type { GtfsScheduleBundle } from "../src/gtfs/schedule-data";

const LOCATIONS = {
  victorySi: { lat: 40.6149, lon: -74.1345 },
  manhattanPickup: { lat: 40.741, lon: -73.989 },
  brooklynGowanus: { lat: 40.635, lon: -74.017 },
};

describe("isOnStatenIsland", () => {
  it("includes Victory Blvd area", () => {
    expect(isOnStatenIsland(LOCATIONS.victorySi.lat, LOCATIONS.victorySi.lon)).toBe(
      true,
    );
  });

  it("excludes Manhattan express pickups", () => {
    expect(
      isOnStatenIsland(
        LOCATIONS.manhattanPickup.lat,
        LOCATIONS.manhattanPickup.lon,
      ),
    ).toBe(false);
  });

  it("excludes Brooklyn Gowanus corridor", () => {
    expect(
      isOnStatenIsland(
        LOCATIONS.brooklynGowanus.lat,
        LOCATIONS.brooklynGowanus.lon,
      ),
    ).toBe(false);
  });
});

describe("stopEligibleForNearMe", () => {
  it("to_city only uses Staten Island stops", () => {
    expect(
      stopEligibleForNearMe(
        "to_city",
        LOCATIONS.victorySi.lat,
        LOCATIONS.victorySi.lon,
      ),
    ).toBe(true);
    expect(
      stopEligibleForNearMe(
        "to_city",
        LOCATIONS.manhattanPickup.lat,
        LOCATIONS.manhattanPickup.lon,
      ),
    ).toBe(false);
  });

  it("from_city only uses off-island pickup stops", () => {
    expect(
      stopEligibleForNearMe(
        "from_city",
        LOCATIONS.manhattanPickup.lat,
        LOCATIONS.manhattanPickup.lon,
      ),
    ).toBe(true);
    expect(
      stopEligibleForNearMe(
        "from_city",
        LOCATIONS.victorySi.lat,
        LOCATIONS.victorySi.lon,
      ),
    ).toBe(false);
  });
});

describe("nearMeLocationHint", () => {
  it("from_city on SI suggests To the city", () => {
    const hint = nearMeLocationHint(
      "from_city",
      LOCATIONS.victorySi.lat,
      LOCATIONS.victorySi.lon,
    );
    expect(hint?.suggestedDirection).toBe("to_city");
  });

  it("to_city in Manhattan suggests From the city", () => {
    const hint = nearMeLocationHint(
      "to_city",
      LOCATIONS.manhattanPickup.lat,
      LOCATIONS.manhattanPickup.lon,
    );
    expect(hint?.suggestedDirection).toBe("from_city");
  });

  it("returns null when direction matches location", () => {
    expect(
      nearMeLocationHint(
        "to_city",
        LOCATIONS.victorySi.lat,
        LOCATIONS.victorySi.lon,
      ),
    ).toBeNull();
    expect(
      nearMeLocationHint(
        "from_city",
        LOCATIONS.manhattanPickup.lat,
        LOCATIONS.manhattanPickup.lon,
      ),
    ).toBeNull();
  });
});

const mixedDirectionBundle = {
  stops: {
    SI: { name: "Victory SI", lat: 40.6127, lon: -74.1265 },
    NY: { name: "E 23 St", lat: 40.741, lon: -73.989 },
    FAR_NY: { name: "Houston", lat: 40.725, lon: -73.997 },
  },
  routeDirectionStops: {
    SIM3C: { 0: ["SI"], 1: ["SI", "NY", "FAR_NY"] },
  },
} as unknown as GtfsScheduleBundle;

describe("findNearestStopForRoute borough filter", () => {
  it("from_city in Manhattan picks Manhattan stop not SI drop-off", () => {
    const hit = findNearestStopForRoute(
      mixedDirectionBundle,
      "SIM3C",
      1,
      LOCATIONS.manhattanPickup.lat,
      LOCATIONS.manhattanPickup.lon,
      "from_city",
    );
    expect(hit?.stopId).toBe("NY");
  });

  it("to_city on SI picks SI stop", () => {
    const hit = findNearestStopForRoute(
      mixedDirectionBundle,
      "SIM3C",
      0,
      LOCATIONS.victorySi.lat,
      LOCATIONS.victorySi.lon,
      "to_city",
    );
    expect(hit?.stopId).toBe("SI");
  });
});

describe("findNearestStopsForRoutes borough filter", () => {
  it("from_city from Manhattan never returns SI stops", () => {
    const rows = findNearestStopsForRoutes(
      mixedDirectionBundle,
      ["SIM3C"],
      1,
      LOCATIONS.manhattanPickup.lat,
      LOCATIONS.manhattanPickup.lon,
      "from_city",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.stopId).toBe("NY");
  });
});