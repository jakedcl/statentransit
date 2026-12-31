import { describe, expect, it } from "vitest";
import { buildNet, dayStart, type RawNet } from "../shared/planner/index.ts";
import { plannerRegionOf } from "../config/planner-regions.ts";
import {
  laterScheduledArrivals,
  nextLaterHours,
  simCoverageLabel,
} from "../client/lib/later-departures.ts";

const TZ = "America/New_York";

function netFrom(raw: RawNet) {
  return buildNet(raw, plannerRegionOf);
}

const midnightNet = netFrom({
  firstDate: "20270102",
  feeds: { "mta-nyct-sim": { through: "2027-01-04" } },
  stops: {
    "1": { name: "A", lat: 40.544, lon: -74.165, mode: "bus" },
    "2": { name: "B", lat: 40.758, lon: -73.985, mode: "bus" },
  },
  routes: {
    SIM4: { mode: "bus", name: "SIM4", short: "SIM4", color: "#00a", text: "#fff" },
  },
  services: ["111"],
  patterns: [
    {
      route: "SIM4",
      dir: "0",
      sign: "Midtown",
      stops: ["1", "2"],
      profiles: [[0, 40]],
      trips: [
        [0, 23 * 60 + 50, 0, "late-2350"],
        [0, 24 * 60 + 20, 0, "late-0020"],
      ],
    },
  ],
});

const coverageNet = netFrom({
  firstDate: "20270102",
  feeds: { "mta-nyct-sim": { through: "2027-01-03" } },
  stops: {
    "1": { name: "A", lat: 40.544, lon: -74.165, mode: "bus" },
    "2": { name: "B", lat: 40.758, lon: -73.985, mode: "bus" },
  },
  routes: {
    SIM4: { mode: "bus", name: "SIM4", short: "SIM4", color: "#00a", text: "#fff" },
  },
  services: ["11"],
  patterns: [
    {
      route: "SIM4",
      dir: "0",
      sign: "Midtown",
      stops: ["1", "2"],
      profiles: [[0, 40]],
      trips: [[0, 21 * 60, 0, "evening"]],
    },
  ],
});

const clusterNet = netFrom({
  firstDate: "20270102",
  feeds: { "mta-nyct-sim": { through: "2027-01-04" } },
  stops: {
    "1": { name: "A", lat: 40.544, lon: -74.165, mode: "bus" },
    "3": { name: "A2", lat: 40.5442, lon: -74.1652, mode: "bus" },
    "2": { name: "B", lat: 40.758, lon: -73.985, mode: "bus" },
  },
  routes: {
    SIM4: { mode: "bus", name: "SIM4", short: "SIM4", color: "#00a", text: "#fff" },
  },
  services: ["111"],
  patterns: [
    {
      route: "SIM4",
      dir: "0",
      sign: "Midtown",
      stops: ["1", "3", "2"],
      profiles: [[0, 2, 40]],
      trips: [
        [0, 8 * 60, 0, "shared-trip"],
        [0, 9 * 60, 0, "later-trip"],
      ],
    },
  ],
});

describe("later departures", () => {
  it("adds four hours per tap, up to twelve", () => {
    expect(nextLaterHours(0)).toBe(4);
    expect(nextLaterHours(4)).toBe(8);
    expect(nextLaterHours(8)).toBe(12);
    expect(nextLaterHours(12)).toBe(12);
  });

  it("includes a trip after midnight that belongs to the evening service day", () => {
    const start = dayStart("20270102", TZ);
    const nowMs = start + (23 * 60 + 40) * 60_000;
    const result = laterScheduledArrivals({
      net: midnightNet,
      stopIds: ["1"],
      hours: 4,
      nowMs,
      shown: [
        {
          routeShortName: "SIM4",
          tripId: "late-2350",
          aimedArrivalTime: new Date(start + (23 * 60 + 50) * 60_000).toISOString(),
        },
      ],
    });
    expect(result.arrivals.map((row) => row.tripId)).toEqual(["late-0020"]);
    expect(result.arrivals[0]?.trackingState).toBe("scheduled");
    expect(Date.parse(result.arrivals[0]!.aimedArrivalTime!)).toBe(start + (24 * 60 + 20) * 60_000);
  });

  it("stops at the end of coverage and names the date", () => {
    const start = dayStart("20270103", TZ);
    const nowMs = start + 20 * 60 * 60_000;
    const result = laterScheduledArrivals({
      net: coverageNet,
      stopIds: ["1"],
      hours: 12,
      nowMs,
      shown: [],
    });
    expect(result.scheduleEnded).toBe(true);
    expect(result.coverageLabel).toBe("January 3, 2027");
    expect(simCoverageLabel(coverageNet)).toBe("January 3, 2027");
    expect(result.arrivals.every((row) => Date.parse(row.aimedArrivalTime!) <= start + 30 * 60 * 60_000)).toBe(
      true,
    );
  });

  it("keeps one row when the same trip calls at two stop IDs on the page", () => {
    const start = dayStart("20270102", TZ);
    const nowMs = start + 7 * 60 * 60_000;
    const result = laterScheduledArrivals({
      net: clusterNet,
      stopIds: ["1", "3"],
      hours: 4,
      nowMs,
      shown: [
        {
          routeShortName: "SIM4",
          tripId: "MTA NYCT_shared-trip",
          aimedArrivalTime: new Date(start + 8 * 60 * 60_000).toISOString(),
        },
      ],
    });
    expect(result.arrivals.map((row) => row.tripId)).toEqual(["later-trip"]);
  });
});
