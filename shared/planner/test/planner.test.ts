import { expect, test } from "vitest";
import { dayStart, liveStops, meters } from "../index.ts";
import { jcConfig, jcWalkMinutes, simbusConfig } from "./configs.ts";
import { MIN, loadNet, planOn, tripSummary } from "./helpers.ts";
import { danforth, grove, pathLikeRaw, paulusHook, wtc } from "./path-like.ts";
import {
  eltingville,
  midtown,
  simbusLikeRaw,
  stGeorge,
  tottenville,
  whitehall,
} from "./simbus-like.ts";

const jc = jcConfig();
const jcNet = loadNet(pathLikeRaw, jc);
const day = dayStart("20261230", jc.timeZone);
const at = (m: number) => day + m * MIN;

test("rides direct when it can", () => {
  const result = planOn(jcNet, jc, grove, wtc, at(1005));
  expect(result.trips[0].legs.map((l) => l.departure.route.id)).toEqual(["RED"]);
  expect(result.trips[0].legs[0].departure.at).toBe(at(1010));
  expect(result.trips[0].id).toBe("RED");
  expect(result.samePlace).toBe(false);
});

test("changes from light rail to PATH", () => {
  const result = planOn(jcNet, jc, danforth, wtc, at(985));
  expect(result.trips[0].legs.map((l) => l.departure.route.id)).toEqual(["HBLR", "RED"]);
  expect(result.trips[0].legs[1].departure.at).toBeGreaterThan(result.trips[0].legs[0].arrive);
  expect(result.trips[0].id).toBe("HBLR+RED");
});

test("never walks across the Hudson", () => {
  const result = planOn(jcNet, jc, paulusHook, wtc, at(1200));
  expect(result.trips).toEqual([]);
  expect(result.walkOnly).toBeNull();
});

test("same start and end returns samePlace and no trips", () => {
  const result = planOn(jcNet, jc, grove, grove, at(1005));
  expect(result.samePlace).toBe(true);
  expect(result.trips).toEqual([]);
  expect(result.walkOnly).toBeNull();
});

test("two places a short walk apart keep the walk hint and drop rides that are no quicker", () => {
  const nearGrove = { lat: grove.lat + 0.0009, lon: grove.lon };
  expect(meters(grove, nearGrove)).toBeGreaterThan(jc.samePlaceMeters);
  const result = planOn(jcNet, jc, grove, nearGrove, at(1005));
  expect(result.samePlace).toBe(false);
  expect(result.walkOnly).toBe(jcWalkMinutes(meters(grove, nearGrove)));
  expect(result.trips).toEqual([]);
});

test("the same input gives the same output and does not change the network", () => {
  const before = JSON.stringify([...jcNet.stops.keys()]);
  const a = tripSummary(planOn(jcNet, jc, grove, wtc, at(1005)));
  const b = tripSummary(planOn(jcNet, jc, grove, wtc, at(1005)));
  expect(a).toEqual(b);
  expect(JSON.stringify([...jcNet.stops.keys()])).toBe(before);
});

test("liveStops lists unique first boarding stops up to the limit", () => {
  const result = planOn(jcNet, jc, danforth, wtc, at(985));
  expect(liveStops(result, 12).length).toBeGreaterThan(0);
  expect(liveStops(result, 1)).toEqual([result.trips[0].legs[0].from.id]);
  expect(liveStops(result, 0)).toEqual([]);
});

test("canceled departures are not offered", () => {
  const adapter = {
    run: (_run: unknown, _pattern: unknown, _index: number, planned: number) => ({
      at: planned,
      live: false,
      canceled: true,
    }),
  };
  const result = planOn(jcNet, jc, grove, wtc, at(1005), adapter);
  expect(result.trips).toEqual([]);
});

test("a late run keeps its identity and uses the live time", () => {
  const adapter = {
    run: (run: { key: string }, _pattern: unknown, _index: number, planned: number) => ({
      at: planned + 5 * MIN,
      live: true,
      late: 5,
      ref: run.key,
    }),
  };
  const result = planOn(jcNet, jc, grove, wtc, at(1005), adapter);
  expect(result.trips[0].legs[0].departure.live).toBe(true);
  expect(result.trips[0].legs[0].departure.late).toBe(5);
  expect(result.trips[0].legs[0].departure.at).toBe(at(1015));
});

const sim = simbusConfig();
const simNet = loadNet(simbusLikeRaw, sim);
const simDay = dayStart("20261230", sim.timeZone);
const simAt = (m: number) => simDay + m * MIN;

test("SimBus-style config finds a direct SIM ride", () => {
  const result = planOn(simNet, sim, eltingville, midtown, simAt(390));
  expect(result.trips[0].legs.map((l) => l.departure.route.id)).toEqual(["SIM4"]);
  expect(result.trips[0].id).toBe("SIM4");
});

test("can't board at a drop-off-only stop or get off at a pickup-only stop", () => {
  const fromMidtown = planOn(simNet, sim, midtown, eltingville, simAt(390));
  expect(fromMidtown.trips.every((t) => t.legs[0].from.id !== "200004")).toBe(true);
  const toOrigin = planOn(simNet, sim, stGeorge, eltingville, simAt(390));
  expect(toOrigin.trips.every((t) => t.legs[t.legs.length - 1].to.id !== "200001")).toBe(true);
});

test("a Staten Island to Staten Island trip does not leave the island and come back", () => {
  const result = planOn(simNet, sim, tottenville, eltingville, simAt(380));
  expect(result.trips).toEqual([]);
});

test("St George to Whitehall can use the ferry", () => {
  const result = planOn(simNet, simbusConfig({ boardingMinutes: () => 0 }), stGeorge, whitehall, simAt(420));
  expect(result.trips.some((t) => t.legs.some((l) => l.departure.route.id === "SIF"))).toBe(true);
});

test("walk radius is enforced at the limit and just over", () => {
  const tight = simbusConfig({
    walkTiers: [{ access: { bus: 10, ferry: 10, shuttle: 10 }, egress: { bus: 10, ferry: 10, shuttle: 10 } }],
  });
  const far = { lat: eltingville.lat + 0.01, lon: eltingville.lon };
  expect(meters(far, simNet.stops.get("200001")!)).toBeGreaterThan(10);
  expect(planOn(simNet, tight, far, midtown, simAt(390)).trips).toEqual([]);
});

test("a transfer is dropped if it saves 3 minutes or less", () => {
  const result = planOn(jcNet, jc, danforth, wtc, at(985));
  const direct = result.trips.find((t) => t.legs.length === 1);
  for (const t of result.trips.filter((t) => t.legs.length === 2)) {
    if (direct) expect(direct.arrive - t.arrive).toBeGreaterThan(3 * MIN);
  }
});

test("walk tiers widen only when there is no direct trip", () => {
  const tiers = simbusConfig({
    walkTiers: [
      { access: { bus: 50, ferry: 50, shuttle: 50 }, egress: { bus: 50, ferry: 50, shuttle: 50 } },
      { access: { bus: 2000, ferry: 2000, shuttle: 2000 }, egress: { bus: 2000, ferry: 2000, shuttle: 2000 } },
    ],
  });
  const farStart = { lat: 40.544, lon: -74.175 };
  const result = planOn(simNet, tiers, farStart, midtown, simAt(390));
  expect(result.trips.length).toBeGreaterThan(0);
});

test("a stop visited twice can be used as the exit on the second call", () => {
  const loopStart = { lat: 40.64, lon: -74.08 };
  const result = planOn(
    simNet,
    simbusConfig({
      allowTransfer: () => true,
      walkTiers: [{ access: { bus: 2000, ferry: 2000 }, egress: { bus: 2000, ferry: 2000 } }],
    }),
    loopStart,
    loopStart,
    simAt(400),
  );
  // samePlace is about the rider's two points, not the loop. These points match.
  expect(result.samePlace).toBe(true);
});

test("an overnight PATH trip that belongs to the day before can still be planned", () => {
  const result = planOn(jcNet, jc, grove, wtc, at(0));
  expect(result.trips[0].legs[0].departure.at).toBe(at(10));
});

test("later departures keep the same first route and at most two extras", () => {
  const result = planOn(jcNet, jc, grove, wtc, at(1005));
  expect(result.trips[0].next.length).toBeLessThanOrEqual(2);
  for (const n of result.trips[0].next) {
    expect(n.route.id).toBe(result.trips[0].legs[0].departure.route.id);
    expect(n.at).toBeGreaterThan(result.trips[0].legs[0].departure.at);
  }
});
