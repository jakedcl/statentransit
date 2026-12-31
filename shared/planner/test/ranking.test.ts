import { expect, test } from "vitest";
import { buildNet, dayStart, plan, bindDepartures } from "../index.ts";
import type { PlannerConfig, RawNet } from "../types.ts";
import { jcConfig } from "./configs.ts";
import { MIN } from "./helpers.ts";

const TZ = "America/New_York";

function flatRegion(): PlannerConfig {
  return jcConfig({
    regionOf: () => "land",
    walkTiers: [{ access: { bus: 250, rail: 250 }, egress: { bus: 250, rail: 250 } }],
    boardingMinutes: () => 0,
    walkMinutes: (m) => Math.max(1, Math.round(m / 80)),
    transferMeters: 400,
    allowTransfer: () => true,
    routeLabel: (r) => r.id,
    rank: { windowMinutes: 45, transferGainMinutes: 3, maxTrips: 6 },
  });
}

function planRaw(raw: RawNet, config: PlannerConfig, from: { lat: number; lon: number }, to: { lat: number; lon: number }, minute: number) {
  const net = buildNet(raw, config.regionOf);
  const at = dayStart("20261230", TZ) + minute * MIN;
  return plan(net, bindDepartures(net, null, TZ), config, from, to, at);
}

const start = { lat: 40.7, lon: -74.04 };
const end = { lat: 40.72, lon: -74.04 };

test("the 45-minute cutoff is measured after weak transfers are removed", () => {
  // Direct BEST arrives at 10:10. A weak transfer arrives at 10:00 but saves only 2 min,
  // so it is dropped. A later direct at 10:50 is 50 min after the transfer and 40 min
  // after the remaining best, so it must stay.
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { bus: { through: "2027-01-01" }, rail: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "bus" },
      B: { name: "B", lat: 40.71, lon: -74.04, mode: "rail" },
      C: { name: "C", lat: 40.7105, lon: -74.04, mode: "rail" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "bus" },
    },
    routes: {
      BEST: { mode: "bus", name: "Best", short: "BEST", color: "#000", text: "#fff" },
      LATE: { mode: "bus", name: "Late", short: "LATE", color: "#000", text: "#fff" },
      HOP1: { mode: "rail", name: "Hop 1", short: "HOP1", color: "#000", text: "#fff" },
      HOP2: { mode: "rail", name: "Hop 2", short: "HOP2", color: "#000", text: "#fff" },
    },
    services: ["1"],
    patterns: [
      { route: "BEST", dir: "n", sign: "D", stops: ["A", "D"], profiles: [[0, 10]], trips: [[0, 600, 0]] },
      { route: "LATE", dir: "n", sign: "D", stops: ["A", "D"], profiles: [[0, 10]], trips: [[0, 640, 0]] },
      { route: "HOP1", dir: "n", sign: "B", stops: ["A", "B"], profiles: [[0, 5]], trips: [[0, 590, 0]] },
      { route: "HOP2", dir: "n", sign: "D", stops: ["C", "D"], profiles: [[0, 5]], trips: [[0, 603, 0]] },
    ],
  };
  const result = planRaw(raw, flatRegion(), start, end, 580);
  const ids = result.trips.map((t) => t.id);
  expect(ids).toContain("BEST");
  expect(ids).toContain("LATE");
  expect(ids).not.toContain("HOP1+HOP2");
});

test("a transfer that saves exactly 3 minutes is dropped", () => {
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { bus: { through: "2027-01-01" }, rail: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "bus" },
      B: { name: "B", lat: 40.71, lon: -74.04, mode: "rail" },
      C: { name: "C", lat: 40.7104, lon: -74.04, mode: "rail" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "bus" },
    },
    routes: {
      BEST: { mode: "bus", name: "Best", short: "BEST", color: "#000", text: "#fff" },
      HOP1: { mode: "rail", name: "Hop 1", short: "HOP1", color: "#000", text: "#fff" },
      HOP2: { mode: "rail", name: "Hop 2", short: "HOP2", color: "#000", text: "#fff" },
    },
    services: ["1"],
    patterns: [
      { route: "BEST", dir: "n", sign: "D", stops: ["A", "D"], profiles: [[0, 20]], trips: [[0, 600, 0]] },
      { route: "HOP1", dir: "n", sign: "B", stops: ["A", "B"], profiles: [[0, 5]], trips: [[0, 600, 0]] },
      { route: "HOP2", dir: "n", sign: "D", stops: ["C", "D"], profiles: [[0, 8]], trips: [[0, 609, 0]] },
    ],
  };
  const loose = flatRegion();
  loose.rank = { ...loose.rank, transferGainMinutes: 0 };
  expect(planRaw(raw, loose, start, end, 590).trips.map((t) => t.id)).toContain("HOP1+HOP2");
  const result = planRaw(raw, flatRegion(), start, end, 590);
  expect(result.trips.map((t) => t.id)).toEqual(["BEST"]);
});

test("a transfer that saves more than 3 minutes is kept", () => {
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { bus: { through: "2027-01-01" }, rail: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "bus" },
      B: { name: "B", lat: 40.71, lon: -74.04, mode: "rail" },
      C: { name: "C", lat: 40.7104, lon: -74.04, mode: "rail" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "bus" },
    },
    routes: {
      BEST: { mode: "bus", name: "Best", short: "BEST", color: "#000", text: "#fff" },
      HOP1: { mode: "rail", name: "Hop 1", short: "HOP1", color: "#000", text: "#fff" },
      HOP2: { mode: "rail", name: "Hop 2", short: "HOP2", color: "#000", text: "#fff" },
    },
    services: ["1"],
    patterns: [
      { route: "BEST", dir: "n", sign: "D", stops: ["A", "D"], profiles: [[0, 30]], trips: [[0, 600, 0]] },
      { route: "HOP1", dir: "n", sign: "B", stops: ["A", "B"], profiles: [[0, 5]], trips: [[0, 600, 0]] },
      { route: "HOP2", dir: "n", sign: "D", stops: ["C", "D"], profiles: [[0, 8]], trips: [[0, 609, 0]] },
    ],
  };
  const result = planRaw(raw, flatRegion(), start, end, 590);
  expect(result.trips.map((t) => t.id)).toContain("HOP1+HOP2");
});

test("transfer walk at 400 m is allowed and just over is not", () => {
  const raw = (lonC: number): RawNet => ({
    firstDate: "20261230",
    feeds: { rail: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "rail" },
      B: { name: "B", lat: 40.71, lon: -74.04, mode: "rail" },
      C: { name: "C", lat: 40.71, lon: lonC, mode: "rail" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "rail" },
    },
    routes: {
      HOP1: { mode: "rail", name: "Hop 1", short: "HOP1", color: "#000", text: "#fff" },
      HOP2: { mode: "rail", name: "Hop 2", short: "HOP2", color: "#000", text: "#fff" },
    },
    services: ["1"],
    patterns: [
      { route: "HOP1", dir: "n", sign: "B", stops: ["A", "B"], profiles: [[0, 5]], trips: [[0, 600, 0]] },
      { route: "HOP2", dir: "n", sign: "D", stops: ["C", "D"], profiles: [[0, 5]], trips: [[0, 610, 0]] },
    ],
  });
  const config = flatRegion();
  const near = planRaw(raw(-74.04), config, start, end, 590);
  expect(near.trips.some((t) => t.id === "HOP1+HOP2")).toBe(true);
  // ~0.006 deg lon at this latitude is about 500 m.
  const far = planRaw(raw(-74.034), config, start, end, 590);
  expect(far.trips.some((t) => t.id === "HOP1+HOP2")).toBe(false);
});

test("at most maxTrips results are returned", () => {
  const routes: RawNet["routes"] = {};
  const patterns: RawNet["patterns"] = [];
  for (let i = 0; i < 8; i++) {
    const id = `R${i}`;
    routes[id] = { mode: "bus", name: id, short: id, color: "#000", text: "#fff" };
    patterns.push({
      route: id,
      dir: "n",
      sign: "D",
      stops: ["A", "D"],
      profiles: [[0, 10]],
      trips: [[0, 600 + i, 0]],
    });
  }
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { bus: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "bus" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "bus" },
    },
    routes,
    services: ["1"],
    patterns,
  };
  const result = planRaw(raw, flatRegion(), start, end, 590);
  expect(result.trips.length).toBe(6);
});

test("noBoard and noExit positions are honored", () => {
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { bus: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "bus" },
      M: { name: "M", lat: 40.71, lon: -74.04, mode: "bus" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "bus" },
    },
    routes: { R: { mode: "bus", name: "R", short: "R", color: "#000", text: "#fff" } },
    services: ["1"],
    patterns: [
      {
        route: "R",
        dir: "n",
        sign: "D",
        stops: ["A", "M", "D"],
        profiles: [[0, 5, 10]],
        trips: [[0, 600, 0]],
        noBoard: [1],
        noExit: [1],
      },
    ],
  };
  const mid = { lat: 40.71, lon: -74.04 };
  const fromMid = planRaw(raw, flatRegion(), mid, end, 590);
  expect(fromMid.trips).toEqual([]);
  const toMid = planRaw(raw, flatRegion(), start, mid, 590);
  expect(toMid.trips.every((t) => t.legs[0].to.id !== "M")).toBe(true);
});

test("the same route label cannot be both legs", () => {
  const raw: RawNet = {
    firstDate: "20261230",
    feeds: { rail: { through: "2027-01-01" } },
    stops: {
      A: { name: "A", lat: 40.7, lon: -74.04, mode: "rail" },
      B: { name: "B", lat: 40.71, lon: -74.04, mode: "rail" },
      D: { name: "D", lat: 40.72, lon: -74.04, mode: "rail" },
    },
    routes: {
      ATW: { mode: "rail", name: "ATW", short: "ATW", color: "#000", text: "#fff" },
      YEL: { mode: "rail", name: "YEL", short: "YEL", color: "#000", text: "#fff" },
    },
    services: ["1"],
    patterns: [
      { route: "ATW", dir: "n", sign: "B", stops: ["A", "B"], profiles: [[0, 5]], trips: [[0, 600, 0]] },
      { route: "YEL", dir: "n", sign: "D", stops: ["B", "D"], profiles: [[0, 5]], trips: [[0, 610, 0]] },
    ],
  };
  const config = flatRegion();
  config.routeLabel = (r) => (r.id === "ATW" ? "YEL" : r.id);
  const result = planRaw(raw, config, start, end, 590);
  expect(result.trips.every((t) => t.legs.length === 1)).toBe(true);
});
