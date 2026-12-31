import type { Point } from "../shared/planner/types.ts";
import { isInManhattan, isOnStatenIsland } from "./borough.ts";

/** Land you can walk within. Points in different regions are never joined on foot. */
export type PlannerRegion =
  | "si"
  | "manhattan"
  | "brooklyn-queens"
  | "bronx"
  | "roosevelt-island"
  | "governors-island";

const GOVERNORS_ISLAND = {
  latMin: 40.686,
  latMax: 40.6935,
  lonMin: -74.022,
  lonMax: -74.008,
} as const;

const ROOSEVELT_ISLAND = {
  latMin: 40.7505,
  latMax: 40.7735,
  lonMin: -73.956,
  lonMax: -73.941,
} as const;

function inBox(
  lat: number,
  lon: number,
  box: { latMin: number; latMax: number; lonMin: number; lonMax: number },
): boolean {
  return lat >= box.latMin && lat <= box.latMax && lon >= box.lonMin && lon <= box.lonMax;
}

function isInBronx(lat: number, lon: number): boolean {
  return lat >= 40.796 && lon >= -73.934 && lon <= -73.748 && !isInManhattan(lat, lon);
}

/** SimBus planner regions. No walking between these. */
export function plannerRegionOf(p: Point): PlannerRegion {
  const { lat, lon } = p;
  if (inBox(lat, lon, GOVERNORS_ISLAND)) return "governors-island";
  if (inBox(lat, lon, ROOSEVELT_ISLAND)) return "roosevelt-island";
  if (isOnStatenIsland(lat, lon)) return "si";
  if (isInManhattan(lat, lon)) return "manhattan";
  if (isInBronx(lat, lon)) return "bronx";
  return "brooklyn-queens";
}
