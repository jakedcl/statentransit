import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bindDepartures,
  buildNet,
  departures,
  type RawNet,
  type Trip,
} from "../shared/planner/index.ts";
import { simbusPlannerConfig } from "../config/planner.ts";
import { dayStart } from "../shared/planner/time.ts";
import { decodeGtfsRt } from "../src/ferry/gtfs-rt-decode.ts";
import { nycFerryLivePayload } from "../src/ferry/nyc-ferry-live.ts";
import type { LiveFerryPayload } from "../client/lib/api.ts";
import {
  createFerryLiveAdapter,
  dropSkippedFerryExits,
  matchFerryTrips,
  nycFerryWithinReach,
} from "../client/lib/plan-live.ts";

const TZ = simbusPlannerConfig.timeZone;
const day = dayStart("20270105", TZ);
const atMin = (minutes: number) => day + minutes * 60_000;

const raw: RawNet = {
  firstDate: "20270105",
  feeds: { "nyc-ferry": { through: "2027-12-31" } },
  services: ["1"],
  stops: {
    "nycf:137": { name: "St. George", lat: 40.646, lon: -74.074, mode: "ferry" },
    "nycf:87": { name: "Wall St/Pier 11", lat: 40.703, lon: -74.006, mode: "ferry" },
  },
  routes: {
    "nycf:SG": { mode: "ferry", name: "St. George", short: "SG", color: "#E31C79", text: "#FFFFFF" },
  },
  patterns: [{
    route: "nycf:SG",
    dir: "0",
    sign: "Wall St",
    stops: ["nycf:137", "nycf:87"],
    profiles: [[0, 25]],
    trips: [[0, 8 * 60, 0, "3212"]],
  }],
};

const net = buildNet(raw, simbusPlannerConfig.regionOf);

function feed(partial: Partial<LiveFerryPayload> & Pick<LiveFerryPayload, "trips">): LiveFerryPayload {
  return { at: atMin(8 * 60 - 5), feedAt: atMin(8 * 60 - 5), ...partial };
}

function board(payload: LiveFerryPayload | null) {
  const adapter = createFerryLiveAdapter(net, payload, TZ);
  return departures(net, adapter, TZ, "nycf:137", atMin(7 * 60), atMin(9 * 60));
}

describe("NYC Ferry live adapter", () => {
  it("uses a late prediction and never leaves before the posted time", () => {
    const late = board(feed({
      trips: [{
        id: "3212",
        stops: [["nycf:137", atMin(8 * 60 + 6)], ["nycf:87", atMin(8 * 60 + 31)]],
      }],
    }));
    expect(late).toHaveLength(1);
    expect(late[0]?.live).toBe(true);
    expect(late[0]?.at).toBe(atMin(8 * 60 + 6));
    expect(late[0]?.late).toBe(6);

    const early = board(feed({
      trips: [{
        id: "3212",
        stops: [["nycf:137", atMin(8 * 60 - 4)], ["nycf:87", atMin(8 * 60 + 21)]],
      }],
    }));
    expect(early[0]?.at).toBe(atMin(8 * 60));
    expect(early[0]?.live).toBe(true);
  });

  it("drops a canceled boat and a skipped boarding stop", () => {
    const canceled = board(feed({
      trips: [{ id: "3212", canceled: true, stops: [["nycf:137", atMin(8 * 60)], ["nycf:87", atMin(8 * 60 + 25)]] }],
    }));
    expect(canceled).toHaveLength(1);
    expect(canceled[0]?.canceled).toBe(true);

    const bare = board(feed({
      trips: [{ id: "3212", canceled: true, stops: [] }],
    }));
    expect(bare[0]?.canceled).toBe(true);

    const skipped = board(feed({
      trips: [{ id: "3212", stops: [["nycf:137", 0, 1], ["nycf:87", atMin(8 * 60 + 25)]] }],
    }));
    expect(skipped[0]?.canceled).toBe(true);
  });

  it("matches a renumbered boat by stops and time", () => {
    const rows = board(feed({
      trips: [{
        id: "9999",
        stops: [["nycf:137", atMin(8 * 60 + 2)], ["nycf:87", atMin(8 * 60 + 27)]],
      }],
    }));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.at).toBe(atMin(8 * 60 + 2));
  });

  it("ignores a failed feed", () => {
    const adapter = createFerryLiveAdapter(net, feed({ trips: null }), TZ);
    expect(adapter).toBeNull();
    const scheduled = bindDepartures(net, null, TZ)("nycf:137", atMin(7 * 60), atMin(9 * 60));
    expect(scheduled[0]?.live).toBe(false);
    expect(scheduled[0]?.at).toBe(atMin(8 * 60));
  });

  it("does not exit at a skipped stop", () => {
    const payload = feed({
      trips: [{ id: "3212", stops: [["nycf:137", atMin(8 * 60 + 1)], ["nycf:87", 0, 1]] }],
    });
    const rows = board(payload);
    expect(rows).toHaveLength(1);
    const trip = {
      legs: [{
        departure: rows[0]!,
        exit: 1,
      }],
    } as Trip;
    expect(dropSkippedFerryExits([trip], net, payload, TZ)).toEqual([]);
  });

  it("matches a boat whose update lists only the stops still ahead", () => {
    const payload = feed({
      trips: [{ id: "3212", stops: [["nycf:87", atMin(8 * 60 + 28)]] }],
    });
    const matched = matchFerryTrips(net, payload.trips!, payload.at, TZ);
    expect([...matched.values()].map((row) => row.trip.id)).toEqual(["3212"]);
    expect([...matched.values()][0]?.offset).toBe(1);
  });

  it("matches the recorded trip-update feed to the committed schedule by id", () => {
    const bytes = readFileSync(join(import.meta.dirname, "fixtures/nycferry/rt/tripupdate.pb"));
    const decoded = decodeGtfsRt(bytes);
    const payload = nycFerryLivePayload(
      {
        fetchedAt: new Date(decoded.timestamp! * 1000).toISOString(),
        feedTimestamp: decoded.timestamp,
        tripUpdates: decoded.tripUpdates,
        vehicles: [],
        alerts: [],
      },
      decoded.timestamp! * 1000,
    );
    const rawNet = JSON.parse(
      readFileSync(join(import.meta.dirname, "../src/data/net/nyc-ferry.json"), "utf8"),
    ) as RawNet;
    const liveNet = buildNet(rawNet, simbusPlannerConfig.regionOf);
    const matched = matchFerryTrips(liveNet, payload.trips!, payload.at, TZ);
    const matchedIds = new Set([...matched.values()].map((row) => row.trip.id));
    expect(payload.trips?.length).toBe(decoded.tripUpdates.length);
    expect(matchedIds.size).toBe(decoded.tripUpdates.length);
  });

  it("calls the feed only when a landing is within reach", () => {
    expect(nycFerryWithinReach(net, { lat: 40.6462, lon: -74.074 }, { lat: 40.56, lon: -74.17 })).toBe(true);
    expect(nycFerryWithinReach(net, { lat: 40.56, lon: -74.17 }, { lat: 40.50, lon: -74.25 })).toBe(false);
  });
});
