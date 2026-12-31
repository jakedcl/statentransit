import type { PlannerConfig, Point, Route } from "../shared/planner/types.ts";
import { plannerRegionOf } from "./planner-regions.ts";
import { streetWalkMeters } from "./trip-planner.ts";
import { walkMinutesForDistance } from "./walking.ts";

export { plannerRegionOf } from "./planner-regions.ts";

const BUS_TIER_1_ACCESS_M = 619;
const BUS_TIER_1_EGRESS_M = 495;
const BUS_TIER_2_EGRESS_M = 743;
const BUS_TIER_3_ACCESS_M = 929;

/** SimBus planner limits. Ferries and transfers stay off until S13. */
export const simbusPlannerConfig: PlannerConfig = {
  timeZone: "America/New_York",
  regionOf: plannerRegionOf,
  walkMinutes: (meters) => walkMinutesForDistance(streetWalkMeters(meters)),
  walkTiers: [
    { access: { bus: BUS_TIER_1_ACCESS_M }, egress: { bus: BUS_TIER_1_EGRESS_M } },
    { access: { bus: BUS_TIER_1_ACCESS_M }, egress: { bus: BUS_TIER_2_EGRESS_M } },
    { access: { bus: BUS_TIER_3_ACCESS_M }, egress: { bus: BUS_TIER_2_EGRESS_M } },
  ],
  maxWalkTotalMinutes: 30,
  boardingMinutes: (mode) => (mode === "ferry" ? 2 : 0),
  transferMeters: 800,
  allowTransfer: () => false,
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
