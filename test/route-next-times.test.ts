import { afterEach, describe, expect, it } from "vitest";
import { buildNet, dayStart, type RawNet } from "../shared/planner/index.ts";
import { plannerRegionOf } from "../config/planner-regions.ts";
import {
  nextDeparturesForDirection,
  resetRouteNextTimesForTests,
  scheduledTimeForStop,
} from "../client/lib/route-next-times.ts";

const TZ = "America/New_York";

const raw: RawNet = {
  firstDate: "20261231",
  feeds: { "mta-nyct-sim": { through: "2027-01-02" } },
  stops: {
    "103": { name: "Pickup", lat: 40.544, lon: -74.165, mode: "bus" },
    "104": { name: "Next pickup", lat: 40.55, lon: -74.16, mode: "bus" },
    "200": { name: "Drop off", lat: 40.758, lon: -73.985, mode: "bus" },
    "205": { name: "Return pickup", lat: 40.75, lon: -73.99, mode: "bus" },
  },
  routes: {
    SIM1: { mode: "bus", name: "SIM1", short: "SIM1", color: "#00a", text: "#fff" },
  },
  services: ["111"],
  patterns: [
    {
      route: "SIM1",
      dir: "0",
      sign: "Midtown",
      stops: ["103", "104", "200"],
      profiles: [[0, 8, 40]],
      trips: [
        [0, 12 * 60 + 20, 0, "out-1220"],
        [0, 16 * 60 + 10, 0, "out-1610"],
      ],
      noExit: [0],
      noBoard: [2],
    },
    {
      route: "SIM1",
      dir: "1",
      sign: "Staten Island",
      stops: ["205", "103"],
      profiles: [[0, 40]],
      trips: [[0, 12 * 60 + 30, 0, "back-1230"]],
      noExit: [0],
      noBoard: [1],
    },
  ],
};

const net = buildNet(raw, plannerRegionOf);

afterEach(() => {
  resetRouteNextTimesForTests();
});

describe("route next times", () => {
  it("hides the scheduled time when a live bus is heading to the stop", () => {
    expect(scheduledTimeForStop(1_700_000_000_000, true)).toBeNull();
    expect(scheduledTimeForStop(1_700_000_000_000, false)).toBe(1_700_000_000_000);
    expect(scheduledTimeForStop(undefined, false)).toBeNull();
  });

  it("shows the next departure within 3 hours and leaves a later gap empty", () => {
    const noon = dayStart("20261231", TZ) + 12 * 60 * 60_000;
    const times = nextDeparturesForDirection({
      net,
      routeId: "SIM1",
      directionId: 0,
      stopIds: ["103", "104", "200"],
      nowMs: noon,
    });
    expect(times.byStop.get("103")).toBe(noon + 20 * 60_000);
    expect(times.byStop.get("104")).toBe(noon + 28 * 60_000);
    expect(times.byStop.has("200")).toBe(false);
    expect(times.any).toBe(true);

    resetRouteNextTimesForTests();
    const gap = nextDeparturesForDirection({
      net,
      routeId: "SIM1",
      directionId: 0,
      stopIds: ["103", "104"],
      nowMs: noon + 60 * 60_000,
    });
    expect(gap.any).toBe(false);
    expect(gap.byStop.size).toBe(0);
  });

  it("reuses one result for the same direction and minute", () => {
    const noon = dayStart("20261231", TZ) + 12 * 60 * 60_000;
    const first = nextDeparturesForDirection({
      net,
      routeId: "SIM1",
      directionId: 1,
      stopIds: ["205"],
      nowMs: noon + 10_000,
    });
    const again = nextDeparturesForDirection({
      net,
      routeId: "SIM1",
      directionId: 1,
      stopIds: ["205"],
      nowMs: noon + 40_000,
    });
    expect(again).toBe(first);
    expect(first.byStop.get("205")).toBe(noon + 30 * 60_000);
  });
});
