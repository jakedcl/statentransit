import type { PlannerConfig, Point, Route } from "../types.ts";

const RIVER: [number, number][] = [
  [40.6, -74.055],
  [40.66, -74.05],
  [40.7, -74.026],
  [40.715, -74.0235],
  [40.735, -74.0185],
  [40.76, -74.0105],
  [40.78, -73.9995],
  [40.8, -73.985],
  [40.85, -73.955],
  [40.9, -73.93],
];

/** Hudson split used by jctransit. West is New Jersey. */
export function jcRegionOf(p: Point): string {
  if (p.lat <= RIVER[0][0]) return p.lon < RIVER[0][1] ? "nj" : "ny";
  for (let i = 1; i < RIVER.length; i++) {
    const [la, lo] = RIVER[i - 1];
    const [lb, lp] = RIVER[i];
    if (p.lat <= lb) return p.lon < lo + ((p.lat - la) / (lb - la)) * (lp - lo) ? "nj" : "ny";
  }
  return p.lon < RIVER[RIVER.length - 1][1] ? "nj" : "ny";
}

export const jcWalkMinutes = (m: number) => Math.max(1, Math.round((m * 1.25) / 80));

export function jcConfig(over: Partial<PlannerConfig> = {}): PlannerConfig {
  return {
    timeZone: "America/New_York",
    regionOf: jcRegionOf,
    walkMinutes: jcWalkMinutes,
    walkTiers: [
      {
        access: { path: 1600, ferry: 1500, rail: 1300, bus: 700 },
        egress: { path: 1600, ferry: 1500, rail: 1300, bus: 700 },
      },
    ],
    boardingMinutes: () => 1,
    transferMeters: 400,
    allowTransfer: ({ first, second }) => !(first.mode === "bus" && second.mode === "bus"),
    routeLabel: (r: Route) => (r.id === "ATW" ? "YEL" : r.id),
    searchMinutes: 90,
    rank: { windowMinutes: 45, transferGainMinutes: 3, maxTrips: 6 },
    walkOnlyMaxMinutes: 30,
    samePlaceMeters: 75,
    ...over,
  };
}

export function simbusRegionOf(p: Point): string {
  if (p.lat >= 40.49 && p.lat <= 40.66 && p.lon >= -74.26 && p.lon <= -74.05) return "si";
  if (p.lon > -74.03 && p.lat > 40.69 && p.lat < 40.88) return "manhattan";
  return "other";
}

export function simbusWalkMinutes(meters: number): number {
  const street = meters * 1.3;
  return Math.max(1, Math.ceil(street / 1.3 / 60) + 1);
}

export function simbusConfig(over: Partial<PlannerConfig> = {}): PlannerConfig {
  return {
    timeZone: "America/New_York",
    regionOf: simbusRegionOf,
    walkMinutes: simbusWalkMinutes,
    walkTiers: [
      { access: { bus: 619, ferry: 1500, shuttle: 619 }, egress: { bus: 495, ferry: 1500, shuttle: 619 } },
      { access: { bus: 619, ferry: 1500, shuttle: 619 }, egress: { bus: 743, ferry: 1500, shuttle: 619 } },
      { access: { bus: 929, ferry: 1500, shuttle: 619 }, egress: { bus: 743, ferry: 1500, shuttle: 619 } },
    ],
    maxWalkTotalMinutes: 30,
    boardingMinutes: (mode) => (mode === "ferry" ? 2 : 0),
    transferMeters: 800,
    allowTransfer: ({ from, to, alight }) =>
      !(simbusRegionOf(from) === "si" && simbusRegionOf(to) === "si" && alight.region !== "si"),
    routeLabel: (r: Route) => r.short,
    searchMinutes: 90,
    rank: { windowMinutes: 45, transferGainMinutes: 3, maxTrips: 4 },
    walkOnlyMaxMinutes: 30,
    samePlaceMeters: 75,
    ...over,
  };
}
