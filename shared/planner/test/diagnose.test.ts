import { expect, test } from "vitest";
import { bindDepartures, dayStart, diagnose } from "../index.ts";
import { jcConfig, simbusConfig } from "./configs.ts";
import { loadNet } from "./helpers.ts";
import { MIN } from "./helpers.ts";
import { grove, pathLikeRaw, wtc } from "./path-like.ts";
import { simbusLikeRaw } from "./simbus-like.ts";

const jc = jcConfig();
const jcNet = loadNet(pathLikeRaw, jc);
const day = dayStart("20261230", jc.timeZone);
const at = (m: number) => day + m * MIN;
const jcDeps = bindDepartures(jcNet, null, jc.timeZone);

test("no stops at the start", () => {
  const far = { lat: 40.9, lon: -74.04 };
  const d = diagnose(jcNet, jcDeps, jc, far, wtc, at(1000));
  expect(d.reason).toBe("no_stops_start");
  expect(d.nearestStart).not.toBeNull();
});

test("no stops at the end", () => {
  const far = { lat: 40.9, lon: -73.9 };
  const d = diagnose(jcNet, jcDeps, jc, grove, far, at(1000));
  expect(d.reason).toBe("no_stops_end");
});

test("no stops at either end", () => {
  const d = diagnose(jcNet, jcDeps, jc, { lat: 41.2, lon: -74.5 }, { lat: 41.3, lon: -73.5 }, at(1000));
  expect(d.reason).toBe("no_stops_both");
});

test("not running when a connection exists later", () => {
  const d = diagnose(jcNet, jcDeps, jc, grove, wtc, at(1300));
  expect(d.reason).toBe("not_running");
  expect(d.nextServiceAt).not.toBeNull();
  expect(d.nextServiceAt!).toBeGreaterThan(at(1300));
});

test("evening Paulus Hook to WTC is not running, because PATH still connects them", () => {
  const d = diagnose(jcNet, jcDeps, jc, { lat: 40.7138, lon: -74.0324 }, wtc, at(1200));
  expect(d.reason).toBe("not_running");
  expect(d.nextServiceAt).not.toBeNull();
});

test("SimBus-style diagnose reports no connection for an island loop", () => {
  const sim = simbusConfig();
  const net = loadNet(simbusLikeRaw, sim);
  const deps = bindDepartures(net, null, sim.timeZone);
  const simDay = dayStart("20261230", sim.timeZone);
  const d = diagnose(net, deps, sim, { lat: 40.5122, lon: -74.2422 }, { lat: 40.5442, lon: -74.1652 }, simDay + 380 * MIN);
  expect(d.reason).toBe("no_connection");
});

test("each diagnose result names the nearest stops when they exist", () => {
  const d = diagnose(jcNet, jcDeps, jc, grove, wtc, at(1300));
  expect(d.nearestStart?.stop.id).toBe("path-GRV");
  expect(d.nearestEnd?.stop.id).toBe("path-WTC");
});
