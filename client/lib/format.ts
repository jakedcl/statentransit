import type { SchedulePunctuality, StopArrival } from "./types";
import { hasOccupancyData } from "./occupancy";
import { formatMtaDisplayName, titleCaseMtaLabel } from "./mta-label";

export function arrivalMinute(min: number | null) {
  const hasUnit = min !== null && min > 0;
  const value = min === null ? "—" : hasUnit ? String(min) : "Now";
  const ariaLabel = min === null ? "Time unavailable" :
    hasUnit ? `${min} ${min === 1 ? "minute" : "minutes"}` : value;
  return { value, ariaLabel, hasUnit, isNow: min !== null && !hasUnit };
}

export function formatMinutes(min: number | null): string {
  return arrivalMinute(min).value;
}

export function formatMinutesWithUnit(min: number | null): string {
  const { value, hasUnit } = arrivalMinute(min);
  return hasUnit ? `${value} min` : value;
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
  if (!o || !hasOccupancyData(o)) return null;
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
  if (!o || !hasOccupancyData(o)) return null;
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

const NY_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Whole New York calendar days from `now` to `at` (0 = today, 1 = tomorrow). */
function nyDaysAhead(at: Date, now: Date): number {
  const [ay, am, ad] = NY_DAY.format(at).split("-").map(Number);
  const [ny, nm, nd] = NY_DAY.format(now).split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(ny, nm - 1, nd)) / 86_400_000);
}

/**
 * A scheduled time for a timetable row. Times today read "4:58 AM"; anything later says which
 * day, so "4:58 AM" on a Friday afternoon is never mistaken for this morning ("Mon 4:58 AM").
 */
export function formatScheduledAt(iso: string | null, now: Date = new Date()): string {
  const time = formatNyTime(iso);
  if (!iso || time === "—") return time;
  const at = new Date(iso);
  const days = nyDaysAhead(at, now);
  if (days <= 0) return time;
  if (days === 1) return `Tomorrow ${time}`;
  const opts: Intl.DateTimeFormatOptions =
    days < 7
      ? { weekday: "short" }
      : { month: "short", day: "numeric" };
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...opts }).format(at);
  return `${day} ${time}`;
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

export { formatMtaDisplayName, titleCaseMtaLabel };

/** "Next service 5:40 AM" today, or "Next service Fri 5:40 AM" on another New York day. */
export function formatNextService(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const time = formatNyTime(iso);
  if (nyDaysAhead(when, now) === 0) return `Next service ${time}`;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }).format(when);
  return `Next service ${weekday} ${time}`;
}

/** Clock time portion of {@link formatNextService} (e.g. "3:13 PM", "Fri 3:13 PM"). */
export function formatNextServiceDetail(iso: string, now: Date = new Date()): string {
  return formatNextService(iso, now).replace(/^Next service\s+/, "");
}

/** Arrivals list line: reuses {@link formatNextService} phrasing for the time portion. */
export function formatNextBusAt(iso: string, now: Date = new Date()): string {
  const detail = formatNextServiceDetail(iso, now);
  return detail ? `Next bus ${detail}` : "";
}
