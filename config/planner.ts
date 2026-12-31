import type { PlannerConfig, Point, Route } from "../shared/planner/types.ts";
import { plannerRegionOf } from "./planner-regions.ts";
import { streetWalkMeters } from "./trip-planner.ts";
import { walkMinutesForDistance } from "./walking.ts";

export { plannerRegionOf } from "./planner-regions.ts";

const BUS_TIER_1_ACCESS_M = 619;
const BUS_TIER_1_EGRESS_M = 495;
const BUS_TIER_2_EGRESS_M = 743;
const BUS_TIER_3_ACCESS_M = 929;
const FERRY_WALK_M = 1500;
const SHUTTLE_WALK_M = 619;

const ferryTier = (accessBus: number, egressBus: number) => ({
  access: { bus: accessBus, ferry: FERRY_WALK_M, shuttle: SHUTTLE_WALK_M },
  egress: { bus: egressBus, ferry: FERRY_WALK_M, shuttle: SHUTTLE_WALK_M },
});

/** SimBus planner limits. Ferries, shuttles, and one change are on. */
export const simbusPlannerConfig: PlannerConfig = {
  timeZone: "America/New_York",
  regionOf: plannerRegionOf,
  walkMinutes: (meters) => walkMinutesForDistance(streetWalkMeters(meters)),
  walkTiers: [
    ferryTier(BUS_TIER_1_ACCESS_M, BUS_TIER_1_EGRESS_M),
    ferryTier(BUS_TIER_1_ACCESS_M, BUS_TIER_2_EGRESS_M),
    ferryTier(BUS_TIER_3_ACCESS_M, BUS_TIER_2_EGRESS_M),
  ],
  maxWalkTotalMinutes: 30,
  boardingMinutes: (mode) => (mode === "ferry" ? 2 : 0),
  transferMeters: 800,
  // A Staten Island trip must not leave the island and come back.
  allowTransfer: ({ from, to, alight }) =>
    !(
      plannerRegionOf(from) === "si" &&
      plannerRegionOf(to) === "si" &&
      plannerRegionOf(alight) !== "si"
    ),
  routeLabel: (route: Route) => route.short,
  searchMinutes: 90,
  rank: { windowMinutes: 45, transferGainMinutes: 3, maxTrips: 4 },
  walkOnlyMaxMinutes: 30,
  samePlaceMeters: 75,
};

export function plannerWalkMinutes(meters: number): number {
  return simbusPlannerConfig.walkMinutes(meters);
}

export function plannerRegion(p: Point): string {
  return plannerRegionOf(p);
}
