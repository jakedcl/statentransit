import { meters, type Trip } from "@planner";
import { titleCaseMtaLabel } from "./mta-label";

export type PlanPoint = {
  lat: number;
  lon: number;
  label?: string;
};

export type PlanRideView = {
  routeShortName: string;
  directionId: 0 | 1;
  boardStopId: string;
  boardStopName: string;
  boardLat: number;
  boardLon: number;
  alightStopId: string;
  alightStopName: string;
  alightLat: number;
  alightLon: number;
  pathStopIds: string[];
  patternStopIds: string[];
  departAt: number;
  arriveAt: number;
  live: boolean;
  headsign: string | null;
};

function dirOf(dir: string): 0 | 1 {
  return dir === "1" ? 1 : 0;
}

/** Display fields for one engine ride. Direct SIM trips have a single ride. */
export function rideView(trip: Trip, index = 0): PlanRideView {
  const leg = trip.legs[index];
  if (!leg) {
    throw new Error("Trip has no ride");
  }
  const board = leg.departure.index;
  const pathStopIds = leg.departure.pattern.stops.slice(board, leg.exit + 1);
  return {
    routeShortName: leg.departure.route.short,
    directionId: dirOf(leg.departure.pattern.dir),
    boardStopId: leg.from.id,
    boardStopName: titleCaseMtaLabel(leg.from.name),
    boardLat: leg.from.lat,
    boardLon: leg.from.lon,
    alightStopId: leg.to.id,
    alightStopName: titleCaseMtaLabel(leg.to.name),
    alightLat: leg.to.lat,
    alightLon: leg.to.lon,
    pathStopIds,
    patternStopIds: leg.departure.pattern.stops,
    departAt: leg.departure.at,
    arriveAt: leg.arrive,
    live: leg.departure.live,
    headsign: leg.departure.pattern.sign || null,
  };
}

export function tripWalkMeters(
  start: PlanPoint,
  end: PlanPoint,
  trip: Trip,
): { toBoard: number; fromAlight: number } {
  const first = rideView(trip);
  const last = rideView(trip, trip.legs.length - 1);
  return {
    toBoard: meters(start, { lat: first.boardLat, lon: first.boardLon }),
    fromAlight: meters({ lat: last.alightLat, lon: last.alightLon }, end),
  };
}

export function minutesUntil(at: number, now: number): number {
  return Math.max(0, Math.round((at - now) / 60_000));
}

export function tripDurationMinutes(trip: Trip): number {
  return Math.max(1, Math.round((trip.arrive - trip.leave) / 60_000));
}

export function isoFromMs(at: number): string {
  return new Date(at).toISOString();
}

export function laterDepartureTimes(trip: Trip): number[] {
  return trip.next.map((row) => row.at);
}
