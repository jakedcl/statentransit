import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildNet, type Pattern, type RawNet, type Route, type Stop } from "@planner";
import { parseCsv } from "../scripts/gtfs-csv.mjs";
import {
  buildAgencyNet,
  gtfsTimeToWholeMinutes,
} from "../scripts/net-patterns.mjs";
import { gtfsTimetable } from "../src/gtfs/timetable-data";
import {
  forEachEntryDeparture,
  type Timetable,
} from "../src/gtfs/timetable";

const ROOT = join(import.meta.dirname, "..");
const SIM_FIXTURE = join(ROOT, "test/fixtures/sim/gtfs");
const SIF_FIXTURE = join(ROOT, "test/fixtures/siferry/gtfs");
const NYCF_FIXTURE = join(ROOT, "test/fixtures/nycferry/gtfs");

function readNet(rel: string): RawNet {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as RawNet;
}

function addDaysYmd(ymd: string, days: number): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d + days));
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function dayIndex(firstDate: string, ymd: string): number {
  let day = 0;
  for (let cursor = firstDate; cursor < ymd; cursor = addDaysYmd(cursor, 1)) day += 1;
  return day;
}

function serviceRunsOn(net: RawNet, service: number, ymd: string): boolean {
  if (ymd < net.firstDate) return false;
  const bits = net.services[service];
  if (!bits) return false;
  const day = dayIndex(net.firstDate, ymd);
  return bits[day] === "1";
}

function dayMaskIndex(ymd: string): number {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  return (new Date(Date.UTC(y, m, d)).getUTCDay() + 6) % 7;
}

function groupRunsOn(group: Timetable["g"][number], ymd: string): boolean {
  const [days, start, end, added, removed] = group;
  if (added.includes(ymd)) return true;
  if (removed.includes(ymd)) return false;
  return ymd >= start && ymd <= end && days[dayMaskIndex(ymd)] === "1";
}

function readGtfs(dir: string, name: string) {
  return parseCsv(readFileSync(join(dir, name), "utf8")) as Array<Record<string, string>>;
}

function tripCallsFromNet(net: RawNet) {
  const byTrip = new Map<
    string,
    { route: string; dir: string; stops: string[]; minutes: number[]; noBoard: number[] }
  >();
  for (const pattern of net.patterns) {
    for (const trip of pattern.trips) {
      const tripId = trip[3];
      if (!tripId) continue;
      const profile = pattern.profiles[trip[2]]!;
      byTrip.set(tripId, {
        route: pattern.route,
        dir: pattern.dir,
        stops: pattern.stops,
        minutes: profile.map((delta) => trip[1] + delta),
        noBoard: pattern.noBoard ?? [],
      });
    }
  }
  return byTrip;
}

function expectRawNet(net: RawNet, agency: string) {
  expect(net.firstDate).toMatch(/^\d{8}$/);
  expect(net.feeds[agency]?.through).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(net.services.length).toBeGreaterThan(0);
  expect(net.services.every((bits) => /^[01]+$/.test(bits))).toBe(true);
  const through = net.feeds[agency]!.through.replaceAll("-", "");
  const span = dayIndex(net.firstDate, through) + 1;
  expect(net.services.every((bits) => bits.length === span)).toBe(true);
  for (const stop of Object.values(net.stops) as Array<Omit<Stop, "id" | "region">>) {
    expect(stop.name).toBeTruthy();
    expect(Number.isFinite(stop.lat)).toBe(true);
    expect(Number.isFinite(stop.lon)).toBe(true);
    expect(stop.mode).toBeTruthy();
  }
  for (const route of Object.values(net.routes) as Array<Omit<Route, "id">>) {
    expect(route.mode).toBeTruthy();
    expect(route.name).toBeTruthy();
    expect(route.short).toBeTruthy();
    expect(route.color).toMatch(/^#/);
    expect(route.text).toMatch(/^#/);
  }
  for (const pattern of net.patterns as Array<Omit<Pattern, "id">>) {
    expect(pattern.route).toBeTruthy();
    expect(pattern.stops.length).toBeGreaterThan(1);
    for (const trip of pattern.trips) {
      expect(Number.isInteger(trip[0])).toBe(true);
      expect(net.services[trip[0]]).toBeTruthy();
    }
  }
  const built = buildNet(net, () => "si");
  expect(built.patterns.length).toBe(net.patterns.length);
}

describe("planner pattern builder", () => {
  it("matches every fixture SIM trip's stops and times to the raw feed", () => {
    const net = buildAgencyNet(SIM_FIXTURE, { agency: "mta-nyct-sim" }) as RawNet;
    expectRawNet(net, "mta-nyct-sim");
    const trips = readGtfs(SIM_FIXTURE, "trips.txt");
    const stopTimes = readGtfs(SIM_FIXTURE, "stop_times.txt");
    const byTrip = tripCallsFromNet(net);
    expect(trips.length).toBeGreaterThan(0);
    for (const trip of trips) {
      const rows = stopTimes
        .filter((row) => row.trip_id === trip.trip_id)
        .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
      const built = byTrip.get(trip.trip_id);
      expect(built, trip.trip_id).toBeTruthy();
      expect(built!.stops).toEqual(rows.map((row) => row.stop_id));
      const start = gtfsTimeToWholeMinutes(rows[0]!.departure_time || rows[0]!.arrival_time);
      expect(built!.minutes).toEqual(
        rows.map((row, i) =>
          i === 0
            ? start
            : gtfsTimeToWholeMinutes(row.arrival_time || row.departure_time),
        ),
      );
    }
  });

  it("marks NYC Ferry Rockaway routes as shuttles and keeps ferry routes as ferries", () => {
    const net = buildAgencyNet(NYCF_FIXTURE, { agency: "nyc-ferry" }) as RawNet;
    expectRawNet(net, "nyc-ferry");
    expect(net.routes["nycf:RES"]?.mode).toBe("shuttle");
    expect(net.routes["nycf:RWS"]?.mode).toBe("shuttle");
    expect(net.routes["nycf:SG"]?.mode).toBe("ferry");
    expect(net.stops["nycf:137"]?.mode).toBe("ferry");
  });

  it("skips inactive SI Ferry threeboat trips and keeps both terminals", () => {
    const net = buildAgencyNet(SIF_FIXTURE, { agency: "nyc-dot-siferry" }) as RawNet;
    expectRawNet(net, "nyc-dot-siferry");
    const trips = net.patterns.flatMap((pattern) => pattern.trips);
    expect(trips.length).toBeGreaterThan(0);
    expect(trips.every((trip) => !String(trip[3]).startsWith("threeboat"))).toBe(true);
    expect(Object.keys(net.stops).sort()).toEqual(["sif:stgeorge", "sif:whitehall"]);
    expect(net.routes["sif:SIF"]?.mode).toBe("ferry");
  });

  it("writes identical files on two runs", () => {
    const dir = mkdtempSync(join(tmpdir(), "net-patterns-"));
    const a = join(dir, "a.json");
    const b = join(dir, "b.json");
    try {
      for (const out of [a, b]) {
        execFileSync(
          "node",
          [
            "--experimental-strip-types",
            "scripts/net-patterns.mjs",
            "--agency",
            "nyc-ferry",
            "--from-dir",
            NYCF_FIXTURE,
            "--out",
            out,
          ],
          { cwd: ROOT },
        );
      }
      expect(readFileSync(a, "utf8")).toBe(readFileSync(b, "utf8"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("committed SIM planner net vs packed timetable", () => {
  const net = readNet("src/data/net/mta-nyct-sim.json");

  function patternCalls(ymd: string) {
    const calls = new Map<string, { tripIds: Set<string>; boardable: boolean }>();
    for (const pattern of net.patterns) {
      const noBoard = new Set(pattern.noBoard ?? []);
      for (const trip of pattern.trips) {
        if (!serviceRunsOn(net, trip[0], ymd)) continue;
        const profile = pattern.profiles[trip[2]]!;
        pattern.stops.forEach((stop, index) => {
          if (index === pattern.stops.length - 1) return;
          const minute = trip[1] + profile[index]!;
          const key = `${stop}|${pattern.route}|${pattern.dir}|${minute}`;
          const prev = calls.get(key) ?? { tripIds: new Set<string>(), boardable: false };
          if (trip[3]) prev.tripIds.add(trip[3]);
          if (!noBoard.has(index)) prev.boardable = true;
          calls.set(key, prev);
        });
      }
    }
    return calls;
  }

  function timetableDepartures(ymd: string) {
    const out = new Map<string, Set<string>>();
    for (const [stop, entries] of Object.entries(gtfsTimetable.t)) {
      for (const entry of entries) {
        const rd = entry[0]!;
        const group = gtfsTimetable.g[entry[1]!];
        if (!group || !groupRunsOn(group, ymd)) continue;
        const route = gtfsTimetable.r[rd >> 1];
        const dir = String(rd & 1);
        let minute = 0;
        forEachEntryDeparture(gtfsTimetable, entry, (delta, tripId) => {
          minute += delta;
          const key = `${stop}|${route}|${dir}|${minute}`;
          const set = out.get(key) ?? new Set<string>();
          if (tripId) set.add(tripId);
          out.set(key, set);
        });
      }
    }
    return out;
  }

  it("is a shared RawNet the planner can load", () => {
    expectRawNet(net, "mta-nyct-sim");
  });

  it.each([
    ["weekday", "20261223"],
    ["Saturday", "20270102"],
    ["Sunday", "20261227"],
    ["holiday", "20270101"],
  ] as const)("matches %s %s apart from dropped duplicates and homebound pickups", (_label, ymd) => {
    const calls = patternCalls(ymd);
    const scheduled = timetableDepartures(ymd);
    expect(scheduled.size).toBeGreaterThan(100);

    for (const [key, tripIds] of scheduled) {
      const call = calls.get(key);
      expect(call, `timetable departure missing from patterns: ${key}`).toBeTruthy();
      expect(
        [...tripIds].some((id) => call!.tripIds.has(id)),
        `timetable trip id missing from patterns: ${key}`,
      ).toBe(true);
    }

    for (const [key, call] of calls) {
      if (!call.boardable) continue;
      expect(scheduled.has(key), `boardable pattern departure missing from timetable: ${key}`).toBe(
        true,
      );
    }
  });

  it("keeps both the current SIM period and the January feed", () => {
    const runsOn = (ymd: string) =>
      net.patterns.some((pattern) =>
        pattern.trips.some((trip) => serviceRunsOn(net, trip[0], ymd)),
      );
    expect(runsOn("20261223")).toBe(true);
    expect(runsOn("20270104")).toBe(true);
    expect(net.feeds["mta-nyct-sim"]!.through >= "2027-03-27").toBe(true);
    expect(net.routes.SIM4X).toBeTruthy();
    expect(net.routes.SIM8X).toBeTruthy();
  });
});

describe("committed ferry planner nets", () => {
  it("uses sif and nycf ids and shuttle mode for Rockaway routes", () => {
    const sif = readNet("src/data/net/nyc-dot-siferry.json");
    const nycf = readNet("src/data/net/nyc-ferry.json");
    expectRawNet(sif, "nyc-dot-siferry");
    expectRawNet(nycf, "nyc-ferry");
    expect(sif.routes["sif:SIF"]).toBeTruthy();
    expect(nycf.routes["nycf:SG"]?.mode).toBe("ferry");
    expect(nycf.routes["nycf:RES"]?.mode).toBe("shuttle");
    expect(nycf.routes["nycf:RWS"]?.mode).toBe("shuttle");
  });
});
