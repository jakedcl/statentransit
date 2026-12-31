import { bindDepartures, buildNet, plan, type RawNet } from "@planner";
import { simbusPlannerConfig } from "@config/planner";
import { loadPlanNet } from "./plan-net";

export type PlanSpeedResult = {
  loadMs: number;
  planMs: number;
  trips: number;
};

declare global {
  interface Window {
    __planSpeed?: PlanSpeedResult;
  }
}

const ELTINGVILLE = { lat: 40.560594, lon: -74.171242 };
const MIDTOWN = { lat: 40.752415, lon: -73.97947 };

/** First schedule plan after a cold load. Used by the S7 speed check. */
export async function runPlanSpeedCheck(): Promise<PlanSpeedResult> {
  const loadStart = performance.now();
  const net = await loadPlanNet();
  const loadMs = performance.now() - loadStart;
  const at = Date.parse("2027-01-05T12:00:00.000Z");
  const deps = bindDepartures(net, null, simbusPlannerConfig.timeZone);
  const planStart = performance.now();
  const result = plan(net, deps, simbusPlannerConfig, ELTINGVILLE, MIDTOWN, at);
  const planMs = performance.now() - planStart;
  const out = { loadMs, planMs, trips: result.trips.length };
  window.__planSpeed = out;
  return out;
}

export function planFixtureSpeed(raw: RawNet, at: number): number {
  const net = buildNet(raw, simbusPlannerConfig.regionOf);
  const deps = bindDepartures(net, null, simbusPlannerConfig.timeZone);
  const start = performance.now();
  plan(net, deps, simbusPlannerConfig, ELTINGVILLE, MIDTOWN, at);
  return performance.now() - start;
}
