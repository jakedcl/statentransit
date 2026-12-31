import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PLANNER_NET_AGENCY_FILES,
  PLANNER_NET_GZIP_LIMIT,
  joinPlannerNets,
  plannerNetHash,
  plannerNetPointer,
} from "../scripts/join-planner-net.mjs";

const root = join(import.meta.dirname, "..");

function tinyNet(firstDate: string, service: string, stopId: string, feed: string) {
  return {
    firstDate,
    feeds: { [feed]: { through: "2027-01-02" } },
    stops: { [stopId]: { name: stopId, lat: 40.6, lon: -74.1, mode: "bus" } },
    routes: { R: { mode: "bus", name: "R", short: "R", color: "#000", text: "#fff" } },
    services: [service],
    patterns: [
      {
        route: "R",
        dir: "0",
        sign: "End",
        stops: [stopId, stopId],
        profiles: [[0, 10]],
        trips: [[0, 400, 0, "t1"]],
      },
    ],
  };
}

describe("joinPlannerNets", () => {
  it("takes firstDate from the earliest input file, not today", () => {
    const joined = joinPlannerNets([
      tinyNet("20261012", "11", "a", "sim"),
      tinyNet("20260101", "1111", "b", "sif"),
    ]);
    expect(joined.firstDate).toBe("20260101");
    expect(joined.feeds.sim.through).toBe("2027-01-02");
    expect(joined.stops.a).toBeTruthy();
    expect(joined.stops.b).toBeTruthy();
  });

  it("shifts later calendars so service bits stay on the same dates", () => {
    const joined = joinPlannerNets([
      tinyNet("20260103", "10", "late", "late"),
      tinyNet("20260101", "0011", "early", "early"),
    ]);
    expect(joined.firstDate).toBe("20260101");
    const lateTrip = joined.patterns.find((p) => p.stops[0] === "late")!.trips[0]!;
    const earlyTrip = joined.patterns.find((p) => p.stops[0] === "early")!.trips[0]!;
    expect(joined.services[lateTrip[0]]).toBe("0010");
    expect(joined.services[earlyTrip[0]]).toBe("0011");
  });

  it("joins the committed agency files under the gzip ceiling", () => {
    const nets = PLANNER_NET_AGENCY_FILES.map((rel) =>
      JSON.parse(readFileSync(join(root, rel), "utf8")),
    );
    const joined = joinPlannerNets(nets);
    expect(joined.firstDate).toBe(
      nets.map((n: { firstDate: string }) => n.firstDate).sort()[0],
    );
    const json = JSON.stringify(joined);
    const gzip = gzipSync(json).length;
    expect(gzip).toBeLessThanOrEqual(PLANNER_NET_GZIP_LIMIT);
    const pointer = plannerNetPointer(joined, plannerNetHash(json));
    expect(pointer.path).toBe(`/data/transit-net-${pointer.hash}.json`);
    expect(pointer.feeds["mta-nyct-sim"]?.through).toBeTruthy();
  });
});
