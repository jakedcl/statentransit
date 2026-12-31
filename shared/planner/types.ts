/** Every type the planner shares with the apps that call it. */

export type Point = { lat: number; lon: number };

export type Stop<M extends string = string> = Point & {
  id: string;
  name: string;
  mode: M;
  /** Land you can walk within. Set by `buildNet` from `config.regionOf`. */
  region: string;
};

export type Route<M extends string = string> = {
  id: string;
  mode: M;
  name: string;
  short: string;
  color: string;
  text: string;
};

/** Trips with the same stops in the same order, and the same board/exit rules. */
export type Pattern<D extends string = string> = {
  id: number;
  route: string;
  dir: D;
  sign: string;
  stops: string[];
  /** Minutes from trip start, one row per profile and one value per stop. */
  profiles: number[][];
  trips: [service: number, start: number, profile: number, id?: string][];
  /** Positions in `stops`, not stop ids. */
  noBoard?: number[];
  noExit?: number[];
};

/** Same shape as jctransit's RawNet, so `transit.json` does not change. */
export type RawNet<M extends string = string, D extends string = string> = {
  firstDate: string;
  feeds: Record<string, { through: string }>;
  stops: Record<string, Point & { name: string; mode: M }>;
  routes: Record<string, Omit<Route<M>, "id">>;
  services: string[];
  patterns: Omit<Pattern<D>, "id">[];
};

export type Net<M extends string = string, D extends string = string> = {
  firstDate: string;
  feeds: RawNet<M, D>["feeds"];
  stops: Map<string, Stop<M>>;
  routes: Map<string, Route<M>>;
  services: string[];
  patterns: Pattern<D>[];
  /** Every pattern that calls at a stop, with its position in that pattern. */
  calls: Map<string, Call<D>[]>;
};

export type Call<D extends string = string> = { pattern: Pattern<D>; index: number };

export type Run = {
  key: string;
  id?: string;
  day: number;
  start: number;
  profile: number[];
};

export type Departure<M extends string = string, D extends string = string> = {
  key: string;
  route: Route<M>;
  pattern: Pattern<D>;
  /** Position of the boarding stop in the pattern. */
  index: number;
  at: number;
  live: boolean;
  canceled?: boolean;
  /** Minutes late against the schedule, when known. */
  late?: number;
  profile: number[];
  /** Predicted times by stop position, when the feed gives them. */
  times?: Map<number, number>;
  /** App's own id, e.g. a vehicle, for the map. */
  ref?: string;
};

/** All the planner knows about time. Live is already merged in. */
export type Departures<M extends string = string, D extends string = string> = (
  stopId: string,
  from: number,
  to: number,
) => readonly Departure<M, D>[];

export type Leg<M extends string = string, D extends string = string> = {
  departure: Departure<M, D>;
  from: Stop<M>;
  to: Stop<M>;
  exit: number;
  arrive: number;
};

export type Trip<M extends string = string, D extends string = string> = {
  /** Stable: route labels joined by `+`. */
  id: string;
  leave: number;
  arrive: number;
  walkTo: number;
  transferWalk: number;
  walkFrom: number;
  legs: Leg<M, D>[];
  /** Later departures of the first leg. */
  next: Departure<M, D>[];
};

export type Plan<M extends string = string, D extends string = string> = {
  trips: Trip<M, D>[];
  walkOnly: number | null;
  samePlace: boolean;
};

export type WalkTier = {
  access: Record<string, number>;
  egress: Record<string, number>;
};

export type PlannerConfig<M extends string = string> = {
  timeZone: string;
  /** Land you can walk within. Points in different regions are never joined on foot. */
  regionOf(p: Point): string;
  walkMinutes(meters: number): number;
  /** Tried in order until one gives a direct trip. Straight-line meters by mode. */
  walkTiers: WalkTier[];
  maxWalkTotalMinutes?: number;
  boardingMinutes(mode: string): number;
  transferMeters: number;
  allowTransfer(t: {
    from: Point;
    to: Point;
    alight: Stop<M>;
    board: Stop<M>;
    first: Route<M>;
    second: Route<M>;
  }): boolean;
  /** Routes riders treat as one line. */
  routeLabel(r: Route<M>): string;
  searchMinutes: number;
  rank: { windowMinutes: number; transferGainMinutes: number; maxTrips: number };
  walkOnlyMaxMinutes: number;
  samePlaceMeters: number;
};

export type LiveRun = {
  at: number;
  live: boolean;
  times?: Map<number, number>;
  late?: number;
  canceled?: boolean;
  ref?: string;
};

export type LiveAdapter<M extends string = string, D extends string = string> = {
  /**
   * Live departures with no scheduled run, and when the schedule takes over again.
   * Must never return the same vehicle that `run` also matches.
   */
  extra?(
    stopId: string,
    calls: Call<D>[],
    from: number,
    to: number,
  ): { departures: Departure<M, D>[]; scheduleFrom?: (p: Pattern<D>) => number };
  /** Live state of one scheduled run at one stop. The adapter sets the final time. */
  run?(run: Run, pattern: Pattern<D>, index: number, planned: number): LiveRun | null;
  /** How long after its scheduled time a run may still show up, by mode. */
  maxLate?(mode: string): number;
};

export type Near<M extends string = string> = { stop: Stop<M>; distance: number };

export type DiagnoseReason =
  | "no_stops_start"
  | "no_stops_end"
  | "no_stops_both"
  | "not_running"
  | "no_connection";

export type Diagnosis<M extends string = string> = {
  reason: DiagnoseReason;
  nearestStart: Near<M> | null;
  nearestEnd: Near<M> | null;
  nextServiceAt: number | null;
};
