import { haversineMeters } from "@config/geo";
import { siferryTerminalByStopId } from "@config/multimodal-hubs";
import type { SiferryDeparture } from "./siferry";

export type LonLat = [number, number];

export type FerryBoat = {
  /** Unique per sailing: trip ids repeat every service day. */
  key: string;
  departure: SiferryDeparture;
  lon: number;
  lat: number;
  /** Compass degrees, 0 = north. */
  bearing: number;
  phase: "boarding" | "crossing";
};

/** Scheduled turnaround: boats dock for about 5 minutes between crossings. */
export const FERRY_BOARDING_MS = 5 * 60_000;
/** Shares of the crossing spent getting up to speed and easing into the slip. */
const SPEED_UP = 0.1;
const SLOW_DOWN = 0.15;
/** Heading is read across this much line on each side, so turns look gradual. */
const BEARING_SPAN_M = 120;

/**
 * Share of the route covered after `elapsed` share of the crossing time:
 * steady acceleration, constant cruise, steady slow-down.
 */
export function ferryProgress(elapsed: number): number {
  const t = Math.min(1, Math.max(0, elapsed));
  const cruise = 1 / (1 - SPEED_UP / 2 - SLOW_DOWN / 2);
  if (t < SPEED_UP) return (cruise * t * t) / (2 * SPEED_UP);
  if (t > 1 - SLOW_DOWN) {
    const left = 1 - t;
    return 1 - (cruise * left * left) / (2 * SLOW_DOWN);
  }
  return cruise * (t - SPEED_UP / 2);
}

function pointAlong(line: readonly LonLat[], lengths: readonly number[], meters: number): LonLat {
  let left = Math.max(0, meters);
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (left <= length && length > 0) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const f = left / length;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    left -= length;
  }
  return line[line.length - 1]!;
}

function compassBearing(from: LonLat, to: LonLat): number {
  const east = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180);
  const north = to[1] - from[1];
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** The route drawn from the boat's own terminal, whichever way the feed stores it. */
function lineFromTerminal(line: readonly LonLat[], stopId: string): readonly LonLat[] {
  const terminal = siferryTerminalByStopId(stopId);
  if (!terminal) return line;
  const away = ([lon, lat]: LonLat) => haversineMeters(lat, lon, terminal.lat, terminal.lon);
  return away(line[0]!) <= away(line[line.length - 1]!) ? line : [...line].reverse();
}

/**
 * Where each boat should be at `nowMs` if it is running on schedule. The Staten
 * Island Ferry publishes no vehicle positions, so this is an estimate.
 */
export function ferryBoatsAt(
  departures: readonly SiferryDeparture[],
  line: readonly LonLat[],
  nowMs: number,
): FerryBoat[] {
  if (line.length < 2) return [];
  const boats: FerryBoat[] = [];
  for (const departure of departures) {
    const left = Date.parse(departure.departureTime);
    const arrives = Date.parse(departure.arrivalTime);
    if (!(arrives > left)) continue;
    if (nowMs < left - FERRY_BOARDING_MS || nowMs >= arrives) continue;

    const path = lineFromTerminal(line, departure.stopId);
    const lengths = path
      .slice(1)
      .map((b, i) => haversineMeters(path[i]![1], path[i]![0], b[1], b[0]));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const at = ferryProgress((nowMs - left) / (arrives - left)) * total;
    const [lon, lat] = pointAlong(path, lengths, at);
    boats.push({
      key: `${departure.stopId}|${departure.departureTime}`,
      departure,
      lon,
      lat,
      bearing: compassBearing(
        pointAlong(path, lengths, at - BEARING_SPAN_M),
        pointAlong(path, lengths, Math.min(total, at + BEARING_SPAN_M)),
      ),
      phase: nowMs < left ? "boarding" : "crossing",
    });
  }
  return boats;
}
