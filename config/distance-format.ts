import { METERS_PER_MILE } from "./geo.ts";

const FEET_PER_METER = 3.28084;
const NEAR_MILES_THRESHOLD = 0.1;

/** Straight-line distance for UI: feet (50 ft steps) under 0.1 mi, else miles to one decimal. */
export function formatDistanceImperial(meters: number): string {
  const miles = meters / METERS_PER_MILE;
  if (miles < NEAR_MILES_THRESHOLD) {
    const feet = Math.round((meters * FEET_PER_METER) / 50) * 50;
    return `${feet} ft`;
  }
  return `${miles.toFixed(1)} mi`;
}