import {
  bindDepartures,
  diagnose,
  liveStops,
  plan,
  type Diagnosis,
  type Net,
  type Plan,
  type Point,
} from "@planner";
import { getAgency } from "@config/agencies";
import { STOP_MONITORING_BATCH_SIZE } from "@config/arrivals";
import { simbusPlannerConfig } from "@config/planner";
import { isPollingSuspended } from "./adaptive-poll-schedule";
import { fetchLiveFerry, fetchStopsMonitoring, type LiveFerryPayload } from "./api";
import {
  createPlanLiveAdapter,
  dropSkippedFerryExits,
  liveIndexAgeMs,
  nycFerryWithinReach,
  type PlanLiveIndex,
} from "./plan-live";
import {
  beginPlanNetUse,
  endPlanNetUse,
  loadPlanNet,
  loadedPlanPointer,
} from "./plan-net";
import type { StopMonitoringPayload } from "./types";

export const PLAN_LIVE_MAX_AGE_MS = 90_000;
export const PLAN_LIVE_AHEAD_MS = 10 * 60_000;
export const PLAN_REFRESH_MS = 30_000;
export const PLAN_LIVE_STOP_LIMIT = STOP_MONITORING_BATCH_SIZE;

export type PlanRunResult = {
  plan: Plan;
  diagnosis: Diagnosis | null;
  live: boolean;
  scheduleUnavailable: boolean;
  feeds: Record<string, { through: string }> | null;
};

export type PlanRunQuery = {
  from: Point;
  to: Point;
  at: number;
  now?: number;
  fetchLive?: (stopIds: string[]) => Promise<Record<string, StopMonitoringPayload | null>>;
  fetchFerry?: () => Promise<LiveFerryPayload>;
};

function dateKeyNy(at: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: simbusPlannerConfig.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(at)
    .split("-")
    .join("");
}

function agencyForRoute(routeId: string): string {
  if (routeId.startsWith("sif:")) return "nyc-dot-siferry";
  if (routeId.startsWith("nycf:")) return "nyc-ferry";
  return "mta-nyct-sim";
}

/** Drop agencies whose schedule ends before the chosen date. */
export function netForDate(net: Net, at: number): { net: Net; unavailable: boolean } {
  const day = dateKeyNy(at);
  const feeds = { ...net.feeds };
  let dropped = false;
  for (const [agency, feed] of Object.entries(feeds)) {
    const through = feed.through.replaceAll("-", "");
    if (through && day > through) {
      delete feeds[agency];
      dropped = true;
    }
  }
  if (!dropped) return { net, unavailable: false };
  const routes = new Map(
    [...net.routes].filter(([, route]) => feeds[agencyForRoute(route.id)]),
  );
  const patterns = net.patterns.filter((pattern) => routes.has(pattern.route));
  const stops = new Map(
    [...net.stops].filter(([id]) =>
      patterns.some((pattern) => pattern.stops.includes(id)),
    ),
  );
  const calls: Net["calls"] = new Map();
  for (const pattern of patterns) {
    pattern.stops.forEach((stop, index) => {
      let list = calls.get(stop);
      if (!list) {
        list = [];
        calls.set(stop, list);
      }
      list.push({ pattern, index });
    });
  }
  return {
    net: { ...net, feeds, routes, patterns, stops, calls },
    unavailable: Object.keys(feeds).length === 0,
  };
}

function simBoardStops(result: Plan): string[] {
  return liveStops(result, PLAN_LIVE_STOP_LIMIT).filter((id) => /^\d+$/.test(id));
}

function liveUsable(index: PlanLiveIndex | null, at: number, now: number): boolean {
  if (!index) return false;
  if (liveIndexAgeMs(index, now) > PLAN_LIVE_MAX_AGE_MS) return false;
  return planUsesLive(at, now);
}

async function defaultFetchLive(
  stopIds: string[],
): Promise<Record<string, StopMonitoringPayload | null>> {
  if (!stopIds.length) return {};
  return fetchStopsMonitoring(stopIds.slice(0, PLAN_LIVE_STOP_LIMIT));
}

function ferryUsable(feed: LiveFerryPayload | null, now: number): boolean {
  if (!feed || feed.trips == null) return false;
  const stamp = feed.feedAt ?? feed.at;
  return now - stamp <= PLAN_LIVE_MAX_AGE_MS;
}

/** Schedule plan, then live SIM times, then diagnose if nothing is found. */
export async function runPlan(query: PlanRunQuery): Promise<PlanRunResult> {
  const now = query.now ?? Date.now();
  beginPlanNetUse();
  try {
    const loaded = await loadPlanNet();
    const { net, unavailable } = netForDate(loaded, query.at);
    const pointer = loadedPlanPointer();
    if (unavailable) {
      return {
        plan: { trips: [], walkOnly: null, samePlace: false },
        diagnosis: null,
        live: false,
        scheduleUnavailable: true,
        feeds: pointer?.feeds ?? loaded.feeds,
      };
    }

    const scheduled = bindDepartures(net, null, simbusPlannerConfig.timeZone);
    let result = plan(net, scheduled, simbusPlannerConfig, query.from, query.to, query.at);
    let usedLive = false;

    const wantLive = planUsesLive(query.at, now);
    const wantFerry =
      wantLive &&
      getAgency("nyc-ferry").enabled &&
      nycFerryWithinReach(net, query.from, query.to);
    if (wantLive && (result.trips.length || wantFerry)) {
      const stopIds = result.trips.length ? simBoardStops(result) : [];
      try {
        const fetchLive = query.fetchLive ?? defaultFetchLive;
        const fetchFerry = query.fetchFerry ?? fetchLiveFerry;
        const [stops, ferry] = await Promise.all([
          stopIds.length
            ? fetchLive(stopIds)
            : Promise.resolve({} as Record<string, StopMonitoringPayload | null>),
          wantFerry ? fetchFerry().catch(() => null) : Promise.resolve(null),
        ]);
        const simFailed = stopIds.some((id) => stops[id] == null);
        const index: PlanLiveIndex | null =
          stopIds.length && !simFailed
            ? { fetchedAt: now, stops }
            : null;
        const simOk = liveUsable(index, query.at, now);
        const ferryOk = ferryUsable(ferry, now);
        if (simOk || ferryOk) {
          const adapter = createPlanLiveAdapter(
            net,
            simOk ? index : null,
            ferryOk ? ferry : null,
            simbusPlannerConfig.timeZone,
          );
          const liveDeps = bindDepartures(net, adapter, simbusPlannerConfig.timeZone);
          result = plan(net, liveDeps, simbusPlannerConfig, query.from, query.to, query.at);
          if (ferryOk) {
            result = {
              ...result,
              trips: dropSkippedFerryExits(result.trips, net, ferry, simbusPlannerConfig.timeZone),
            };
          }
          usedLive = true;
        }
      } catch {
        usedLive = false;
      }
    }

    const diagnosis =
      result.trips.length === 0 && !result.samePlace
        ? diagnose(
            net,
            bindDepartures(net, null, simbusPlannerConfig.timeZone),
            simbusPlannerConfig,
            query.from,
            query.to,
            query.at,
          )
        : null;

    return {
      plan: result,
      diagnosis,
      live: usedLive,
      scheduleUnavailable: false,
      feeds: pointer?.feeds ?? loaded.feeds,
    };
  } finally {
    endPlanNetUse();
  }
}

/** Live boards apply only when the leave time is now or within 10 minutes. */
export function planUsesLive(at: number, now = Date.now()): boolean {
  return at - now <= PLAN_LIVE_AHEAD_MS;
}

export function shouldPollPlan(
  at: number,
  now = Date.now(),
  hidden = isPollingSuspended(),
): boolean {
  if (hidden) return false;
  return planUsesLive(at, now);
}

export function startPlanPolling(
  tick: () => Promise<void>,
  at: () => number,
): () => void {
  let timer: number | null = null;
  let stopped = false;

  const clear = () => {
    if (timer != null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  const schedule = () => {
    clear();
    if (stopped || !shouldPollPlan(at())) return;
    timer = window.setTimeout(() => {
      timer = null;
      void tick().finally(schedule);
    }, PLAN_REFRESH_MS);
  };

  const onVisibility = () => {
    if (shouldPollPlan(at())) {
      void tick().finally(schedule);
    } else {
      clear();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
  }
  schedule();
  return () => {
    stopped = true;
    clear();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}
