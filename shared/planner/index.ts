/** Shared planner engine. Version is in `VERSION`; jctransit pins this folder by git tree hash. */
export const PLANNER_VERSION = "1.0.0";

export type {
  Call,
  Departure,
  Departures,
  DiagnoseReason,
  Diagnosis,
  Leg,
  LiveAdapter,
  LiveRun,
  Near,
  Net,
  Pattern,
  Plan,
  PlannerConfig,
  Point,
  RawNet,
  Route,
  Run,
  Stop,
  Trip,
  WalkTier,
} from "./types.ts";

export { meters } from "./geo.ts";
export { dateKey, dayStart, fromInput, toInput } from "./time.ts";
export { buildNet, canBoard, canExit, nearest } from "./net.ts";
export { arrivalAt, bindDepartures, daysBetween, departures, runs } from "./schedule.ts";
export { liveStops, plan } from "./planner.ts";
export { diagnose } from "./diagnose.ts";
