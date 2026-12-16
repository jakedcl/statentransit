import { sameCanonicalHeadsign } from "@config/destination-label";
import type { StopArrival } from "./types";
import { formatMinutes, formatNyTime, formatScheduledAt } from "./format";

export type ArrivalHeadsignGroup = {
  destinationName: string;
  scheduled: boolean;
  arrivals: StopArrival[];
};

/** One row per headsign (live or scheduled), preserving API order within each group. */
export function groupArrivalsByHeadsign(
  arrivals: StopArrival[],
): ArrivalHeadsignGroup[] {
  const groups: ArrivalHeadsignGroup[] = [];
  for (const arrival of arrivals) {
    const scheduled = arrival.trackingState === "scheduled";
    const last = groups[groups.length - 1];
    if (
      last &&
      last.scheduled === scheduled &&
      sameCanonicalHeadsign(arrival.destinationName, last.destinationName)
    ) {
      last.arrivals.push(arrival);
    } else {
      groups.push({
        destinationName: arrival.destinationName,
        scheduled,
        arrivals: [arrival],
      });
    }
  }
  return groups;
}

export function formatInlineLiveMinutes(
  minutesList: Array<number | null>,
): { text: string; ariaLabel: string } {
  const parts = minutesList.map(formatMinutes);
  const hasUnit = minutesList.some((m) => m !== null && m > 0);
  const text = hasUnit ? `${parts.join(", ")} min` : parts.join(", ");
  const ariaLabel = minutesList
    .map((m) => {
      if (m === null) return "Time unavailable";
      if (m <= 0) return "Now";
      return `${m} ${m === 1 ? "minute" : "minutes"}`;
    })
    .join(", ");
  return { text, ariaLabel };
}

type ClockParts = { body: string; meridiem: string | null };

function parseNyClock(clock: string): ClockParts {
  const match = clock.match(/^(.+?)\s+(AM|PM)$/i);
  if (!match) return { body: clock, meridiem: null };
  return { body: match[1], meridiem: match[2].toUpperCase() };
}

const SCHEDULED_DAY_PREFIX =
  /^(Tomorrow|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/;

/** Inline scheduled times for one headsign row, e.g. `Scheduled 4:44, 4:54 PM`. */
export function formatInlineScheduledTimes(
  isos: Array<string | null>,
  now: Date = new Date(),
): { text: string; ariaLabel: string } {
  const fullLabels = isos.map((iso) => formatScheduledAt(iso, now));
  const ariaLabel = `Scheduled ${fullLabels.join(", ")}`;

  if (fullLabels.length === 1) {
    return { text: ariaLabel, ariaLabel };
  }
  if (fullLabels.some((label) => SCHEDULED_DAY_PREFIX.test(label))) {
    return { text: ariaLabel, ariaLabel };
  }

  const clocks = isos.map((iso) => formatNyTime(iso));
  const parsed = clocks.map(parseNyClock);
  const meridiems = new Set(
    parsed.map((p) => p.meridiem).filter((m): m is string => m != null),
  );

  if (meridiems.size === 1) {
    const meridiem = [...meridiems][0];
    const bodies = parsed.map((p) => p.body);
    return {
      text: `Scheduled ${bodies.join(", ")} ${meridiem}`,
      ariaLabel,
    };
  }

  return { text: `Scheduled ${clocks.join(", ")}`, ariaLabel };
}