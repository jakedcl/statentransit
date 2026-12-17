import { sameCanonicalHeadsign } from "@config/destination-label";
import type { StopArrival } from "./types";
import { formatNyTime, formatScheduledAt } from "./format";

export type ArrivalHeadsignRow = {
  destinationName: string;
  scheduled: boolean;
  /** False when a live row for the same headsign is shown above (dest-continued). */
  showDestination: boolean;
  arrivals: StopArrival[];
};

/**
 * Per headsign: one live row (all live buses inline) and optionally one scheduled row below
 * (all scheduled times inline), even when arrivals interleave in API order.
 */
export function groupArrivalRowsByHeadsign(
  arrivals: StopArrival[],
): ArrivalHeadsignRow[] {
  const byHeadsign: Array<{
    destinationName: string;
    arrivals: StopArrival[];
  }> = [];

  for (const arrival of arrivals) {
    const last = byHeadsign[byHeadsign.length - 1];
    if (
      last &&
      sameCanonicalHeadsign(arrival.destinationName, last.destinationName)
    ) {
      last.arrivals.push(arrival);
    } else {
      byHeadsign.push({
        destinationName: arrival.destinationName,
        arrivals: [arrival],
      });
    }
  }

  const rows: ArrivalHeadsignRow[] = [];
  for (const group of byHeadsign) {
    const live = group.arrivals.filter((a) => a.trackingState !== "scheduled");
    const scheduled = group.arrivals.filter(
      (a) => a.trackingState === "scheduled",
    );

    if (live.length > 0) {
      rows.push({
        destinationName: group.destinationName,
        scheduled: false,
        showDestination: true,
        arrivals: live,
      });
    }
    if (scheduled.length > 0) {
      rows.push({
        destinationName: group.destinationName,
        scheduled: true,
        showDestination: live.length === 0,
        arrivals: scheduled,
      });
    }
  }
  return rows;
}

export function formatInlineLiveMinutes(minutesList: Array<number | null>): {
  text: string;
  ariaLabel: string;
  hasUnit: boolean;
} {
  const known = minutesList.filter((m): m is number => m !== null);
  const displayList = known.length > 0 ? known : minutesList;
  const allPositive = displayList.every((m) => m !== null && m > 0);
  const formatPart = (m: number | null): string => {
    if (m === null) return "—";
    if (m <= 0) return "Now";
    return String(m);
  };
  const text = allPositive
    ? `${displayList.map(formatPart).join(", ")} min`
    : displayList
        .map((m) => {
          if (m === null) return "—";
          if (m <= 0) return "Now";
          return `${m} min`;
        })
        .join(", ");
  const useTrailingUnit = allPositive && displayList.length > 0;
  const hasUnit = useTrailingUnit;
  const ariaLabel = displayList
    .map((m) => {
      if (m === null) return "Time unavailable";
      if (m <= 0) return "Now";
      return `${m} ${m === 1 ? "minute" : "minutes"}`;
    })
    .join(", ");
  return { text, ariaLabel, hasUnit };
}

type ClockParts = { body: string; meridiem: string | null };

function parseNyClock(clock: string): ClockParts {
  const match = clock.match(/^(.+?)\s+(AM|PM)$/i);
  if (!match) return { body: clock, meridiem: null };
  return { body: match[1], meridiem: match[2].toUpperCase() };
}

/** Non-breaking space before meridiem so `5:21` never splits from `PM`. */
function clockNoBreak(clock: string): string {
  return clock.replace(/\s+(AM|PM)$/i, "\u00a0$1");
}

const SCHEDULED_DAY_PREFIX =
  /^(Tomorrow|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/;

export function formatInlineScheduledTimes(
  isos: Array<string | null>,
  now: Date = new Date(),
): { ariaLabel: string; timeSegments: string[] } {
  const fullLabels = isos.map((iso) => formatScheduledAt(iso, now));
  const ariaLabel = `Scheduled ${fullLabels.join(", ")}`;

  if (fullLabels.length === 1) {
    const segment = clockNoBreak(fullLabels[0]);
    return { ariaLabel, timeSegments: [segment] };
  }
  if (fullLabels.some((label) => SCHEDULED_DAY_PREFIX.test(label))) {
    return {
      ariaLabel,
      timeSegments: fullLabels.map((label) => clockNoBreak(label)),
    };
  }

  const clocks = isos.map((iso) => formatNyTime(iso));
  const parsed = clocks.map(parseNyClock);
  const meridiems = new Set(
    parsed.map((p) => p.meridiem).filter((m): m is string => m != null),
  );

  let timeSegments: string[];

  if (meridiems.size === 1) {
    const meridiem = [...meridiems][0];
    if (parsed.length === 1) {
      timeSegments = [clockNoBreak(`${parsed[0].body}\u00a0${meridiem}`)];
    } else {
      timeSegments = [
        ...parsed.slice(0, -1).map((p) => p.body),
        clockNoBreak(`${parsed[parsed.length - 1].body}\u00a0${meridiem}`),
      ];
    }
  } else {
    timeSegments = clocks.map(clockNoBreak);
  }

  return { ariaLabel, timeSegments };
}