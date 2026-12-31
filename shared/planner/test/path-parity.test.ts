import { expect, test } from "vitest";
import { dayStart } from "../index.ts";
import { jcConfig } from "./configs.ts";
import { MIN, loadNet, planOn, tripSummary } from "./helpers.ts";
import { jcLiveAdapter } from "./jc-live.ts";
import { danforth, grove, pathLikeRaw, wtc } from "./path-like.ts";

/**
 * Recorded from jctransit's planner on the PATH-like fixture, then adjusted only
 * where a J2 rule changes the result. Grove to Grove used to return rides; it now
 * returns samePlace. Other queries here are unchanged by those rules.
 */
const jc = jcConfig();
const net = loadNet(pathLikeRaw, jc);
const day = dayStart("20261230", jc.timeZone);
const at = (m: number) => day + m * MIN;

function minutes(plan: ReturnType<typeof planOn>) {
  return tripSummary(plan).map((t) => ({
    id: t.id,
    leave: (t.leave - day) / MIN,
    arrive: (t.arrive - day) / MIN,
    routes: t.routes,
    board: t.board,
    alight: t.alight,
  }));
}

test("PATH-like Grove Street to World Trade Center matches the recorded jctransit ride", () => {
  const result = planOn(net, jc, grove, wtc, at(1005));
  expect(minutes(result)).toEqual([
    {
      id: "RED",
      leave: 1008,
      arrive: 1018,
      routes: ["RED"],
      board: ["path-GRV"],
      alight: ["path-WTC"],
    },
  ]);
});

test("PATH-like Danforth to World Trade Center matches the recorded transfer", () => {
  const result = planOn(net, jc, danforth, wtc, at(985));
  expect(result.trips[0].id).toBe("HBLR+RED");
  expect(result.trips[0].legs.map((l) => l.departure.route.id)).toEqual(["HBLR", "RED"]);
  expect((result.trips[0].legs[0].departure.at - day) / MIN).toBe(995);
  expect((result.trips[0].leave - day) / MIN).toBe(993);
  expect((result.trips[0].arrive - day) / MIN).toBe(1018);
  expect(result.trips[0].walkTo).toBe(1);
  expect(result.trips[0].transferWalk).toBe(3);
  expect(result.trips[0].walkFrom).toBe(1);
});

test("PATH-like live countdown still produces a live first leg", () => {
  const adapter = jcLiveAdapter(
    net,
    {
      at: at(1000),
      path: [{ station: "GRV", line: "RED", dir: "ny", target: "WTC", at: at(1012) }],
      ferry: null,
    },
    jc.timeZone,
  );
  const result = planOn(net, jc, grove, wtc, at(1005), adapter);
  expect(result.trips[0].legs[0].departure.live).toBe(true);
  expect(result.trips[0].legs[0].departure.at).toBe(at(1012));
});

test("PATH-like Grove to Grove is the same-place fix, not five rides", () => {
  const result = planOn(net, jc, grove, grove, at(1005));
  expect(result).toEqual({ trips: [], walkOnly: null, samePlace: true });
});
