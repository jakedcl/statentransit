import { sameCanonicalHeadsign } from "@config/destination-label";
import type { StopArrival } from "./types";
import { arrivalMinute, formatNyTime, formatScheduledAt } from "./format";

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
  const displayList =
    known.length > 0 ? [...known].sort((a, b) => a - b) : minutesList;
  const parts = displayList.map(arrivalMinute);
  const hasUnit = parts.some((part) => part.hasUnit);
  const text = parts.map((part) => part.value).join(", ") + (hasUnit ? " min" : "");
  const ariaLabel = parts.map((part) => part.ariaLabel).join(", ");
  return { text, ariaLabel, hasUnit };
}

/** "Tomorrow 5:27 AM" -> day "Tomorrow", clock "5:27", meridiem "AM"; day is "" for today. */
function scheduledParts(iso: string | null, now: Date) {
  const label = formatScheduledAt(iso, now);
  const time = formatNyTime(iso);
  const day = label.slice(0, label.length - time.length).trim();
  const [clock, meridiem = ""] = time.split(/\s+/);
  return { label, day, clock, meridiem };
}

/**
 * Times for one "Scheduled …" line. The day is said once and AM/PM only where it changes:
 * "Tomorrow 5:27", "5:43", "6:02 AM". No-break spaces keep each segment on one line.
 */
export function formatInlineScheduledTimes(
  isos: Array<string | null>,
  now: Date = new Date(),
): { ariaLabel: string; timeSegments: string[] } {
  const parts = isos.map((iso) => scheduledParts(iso, now));
  const timeSegments = parts.map((part, i) => {
    const next = parts[i + 1];
    const sameDayAsNext = next?.day === part.day;
    const day = part.day !== (parts[i - 1]?.day ?? "") ? part.day : "";
    const meridiem = sameDayAsNext && next.meridiem === part.meridiem ? "" : part.meridiem;
    return [day, part.clock, meridiem].filter(Boolean).join("\u00a0").replace(/ /g, "\u00a0");
  });
  return {
    ariaLabel: `Scheduled ${parts.map((part) => part.label).join(", ")}`,
    timeSegments,
  };
}
