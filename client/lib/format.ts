import type { SchedulePunctuality, StopArrival } from "./types";
import { hasOccupancyData, PASSENGER_INFO_UNAVAILABLE } from "./occupancy";
import { titleCaseMtaLabel } from "./mta-label";

export function formatMinutes(min: number | null): string {
  if (min === null) return "—";
  if (min <= 0) return "Now";
  return String(min);
}

export function formatMinutesWithUnit(min: number | null): string {
  const value = formatMinutes(min);
  return min !== null && min > 0 ? `${value} min` : value;
}

export function punctualityLabel(
  p: SchedulePunctuality,
  delta: number | null,
): string | null {
  if (!p) return null;
  if (p === "on_time") return "On time";
  if (p === "late" && delta != null) return `${delta} min late`;
  if (p === "early" && delta != null) return `${delta} min early`;
  return null;
}

export function formatOccupancyFrom(
  o: StopArrival["occupancy"],
): string | null {
  if (!o || !hasOccupancyData(o)) return PASSENGER_INFO_UNAVAILABLE;
  if (
    typeof o.passengerCount === "number" &&
    typeof o.capacity === "number"
  ) {
    return `${o.passengerCount} / ${o.capacity}`;
  }
  return o.summary ?? o.loadFactor ?? null;
}

export function formatOccupancy(arrival: StopArrival): string | null {
  const o = arrival.occupancy;
  if (!o || !hasOccupancyData(o)) return PASSENGER_INFO_UNAVAILABLE;
  if (
    typeof o.passengerCount === "number" &&
    typeof o.capacity === "number"
  ) {
    return `${o.passengerCount} / ${o.capacity}`;
  }
  return o.summary ?? o.loadFactor ?? null;
}

export function formatObservationAge(seconds: number | null): string {
  if (seconds === null) return "Update time unknown";
  if (seconds < 60) return `Updated ${seconds}s ago`;
  return `Updated ${Math.round(seconds / 60)}m ago`;
}

export function formatNyTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function isExpressRoute(shortName: string): boolean {
  return /^SIM/i.test(shortName) || /^[XB]M/i.test(shortName) || /^X\d/i.test(shortName);
}

export function milesFromMeters(m: number | null): string | null {
  if (m === null) return null;
  if (m < 1600) return `${Math.round(m * 3.28084)} ft`;
  return `${(m / 1609).toFixed(1)} mi`;
}

export function stopsAwayLabel(n: number | null, proximity: string | null): string {
  if (n === null && !proximity) return "";
  // MTA sends 0 stops away for most buses (the next stop counts as current),
  // so prefer its presentable text ("< 1 stop away", "9.7 miles away").
  if (proximity === "approaching") return "Approaching";
  if (proximity === "at stop") return "At stop";
  if (proximity) return proximity;
  if (n !== null && n > 0) return `${n} stops away`;
  if (n === 0) return "Approaching";
  return "";
}

/** Friendly status for vehicle rows (feet/miles, approaching, stops away). */
export function vehicleProximityLabel(v: {
  numberOfStopsAway: number | null;
  distanceFromStopMeters: number | null;
  proximityText: string | null;
}): string {
  const stopLabel = stopsAwayLabel(v.numberOfStopsAway, v.proximityText);
  if (stopLabel) return stopLabel;
  const dist = milesFromMeters(v.distanceFromStopMeters);
  if (dist) return dist;
  return "—";
}

export { titleCaseMtaLabel };

/** "Next service 5:40 AM" today, or "Next service Fri 5:40 AM" on another New York day. */
export function formatNextService(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const day = (d: Date) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).format(d);
  const time = formatNyTime(iso);
  if (day(when) === day(now)) return `Next service ${time}`;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(when);
  return `Next service ${weekday} ${time}`;
}

/** Arrivals list line: reuses {@link formatNextService} phrasing for the time portion. */
export function formatNextBusAt(iso: string, now: Date = new Date()): string {
  const detail = formatNextService(iso, now).replace(/^Next service\s+/, "");
  return detail ? `Next bus at ${detail}` : "";
}
