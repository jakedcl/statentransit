import { expect, test } from "vitest";
import { arrivalAt, bindDepartures, dayStart, departures } from "../index.ts";
import { jcConfig } from "./configs.ts";
import { jcLiveAdapter, type LiveData } from "./jc-live.ts";
import { MIN } from "./helpers.ts";
import { loadNet } from "./helpers.ts";
import { pathLikeRaw } from "./path-like.ts";

const config = jcConfig();
const net = loadNet(pathLikeRaw, config);
const day = dayStart("20261230", config.timeZone);
const at = (m: number) => day + m * MIN;
const live = (part: Partial<LiveData>): LiveData => ({ at: at(1000), path: null, ferry: null, ...part });
const boat = { id: "7", trip: "a" };

test("lists scheduled trips in the window", () => {
  expect(departures(net, null, config.timeZone, "path-GRV", at(1001), at(1100)).map((d) => (d.at - day) / MIN)).toEqual([
    1010, 1020,
  ]);
});

test("finds a trip after midnight that belongs to the day before", () => {
  expect(departures(net, null, config.timeZone, "path-GRV", at(0), at(60)).map((d) => (d.at - day) / MIN)).toEqual([10]);
});

test("lists nothing at the last stop", () => {
  expect(departures(net, null, config.timeZone, "path-WTC", at(0), at(1440))).toEqual([]);
});

test("live PATH times replace the schedule until the last one", () => {
  const adapter = jcLiveAdapter(
    net,
    live({ path: [{ station: "GRV", line: "RED", dir: "ny", target: "WTC", at: at(1012) }] }),
    config.timeZone,
  );
  const list = departures(net, adapter, config.timeZone, "path-GRV", at(1000), at(1100));
  expect(list.map((d) => [(d.at - day) / MIN, d.live])).toEqual([
    [1012, true],
    [1020, false],
  ]);
  expect(arrivalAt(list[0], 2)).toBe(at(1019));
});

test("follows a very late boat by trip id", () => {
  const adapter = jcLiveAdapter(
    net,
    live({
      ferry: {
        boats: [boat],
        trips: [
          { trip: "a", boat: "7", stops: [["17", at(1019)], ["14", at(1039)]] },
          { trip: "b", stops: [["17", at(1030)], ["14", at(1050)]] },
          { trip: "z", stops: [["99", at(1030)]] },
        ],
      },
    }),
    config.timeZone,
  );
  const list = departures(net, adapter, config.timeZone, "ferry-17", at(1000), at(1100));
  expect(list.map((d) => [(d.at - day) / MIN, d.live, d.late])).toEqual([
    [1019, true, 29],
    [1030, false, 0],
  ]);
});

test("falls back to stops and times when ferry trip ids change", () => {
  const adapter = jcLiveAdapter(
    net,
    live({
      ferry: { boats: [boat], trips: [{ trip: "new-id", boat: "7", stops: [["17", at(1032)], ["14", at(1052)]] }] },
    }),
    config.timeZone,
  );
  expect(departures(net, adapter, config.timeZone, "ferry-17", at(1000), at(1100)).map((d) => [(d.at - day) / MIN, d.live])).toEqual([
    [1032, true],
  ]);
});

test("marks a canceled ferry", () => {
  const adapter = jcLiveAdapter(
    net,
    live({ ferry: { boats: [], trips: [{ trip: "b", canceled: true, stops: [["17", at(1030)], ["14", at(1050)]] }] } }),
    config.timeZone,
  );
  expect(departures(net, adapter, config.timeZone, "ferry-17", at(1000), at(1100))[0].canceled).toBe(true);
});

test("a null adapter ignores live data", () => {
  const scheduled = bindDepartures(net, null, config.timeZone)("path-GRV", at(1000), at(1100));
  expect(scheduled.every((d) => !d.live)).toBe(true);
});

test("holiday exceptions hide that service", () => {
  const holiday = loadNet({ ...pathLikeRaw, services: ["0000", "1"] }, config);
  expect(departures(holiday, null, config.timeZone, "path-GRV", at(1000), at(1100))).toEqual([]);
});

test("service that ends mid-search returns nothing past the last day", () => {
  const short = loadNet({ ...pathLikeRaw, services: ["11", "1"] }, config);
  const lastDay = dayStart("20261230", config.timeZone);
  expect(departures(short, null, config.timeZone, "path-GRV", lastDay + 1000 * MIN, lastDay + 1100 * MIN).length).toBeGreaterThan(0);
  const after = dayStart("20261231", config.timeZone);
  expect(departures(short, null, config.timeZone, "path-GRV", after + 1000 * MIN, after + 1100 * MIN)).toEqual([]);
});
