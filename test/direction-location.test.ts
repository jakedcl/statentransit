import { describe, expect, it } from "vitest";
import { nearMeLocationHint } from "../config/borough";
import {
  commuteDirectionForLocation,
  directionToggleMismatch,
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