import { getAgency } from "@config/agencies";
import type { BusAlertsPayload, StopMonitoringPayload } from "./types";

type Listener = () => void;

type FeedStatus = {
  mtaArrivalsDown: boolean;
  mtaPositionsDown: boolean;
  nycFerryLiveDown: boolean;
  alertsFailed: string[];
};

const EMPTY: FeedStatus = {
  mtaArrivalsDown: false,
  mtaPositionsDown: false,
  nycFerryLiveDown: false,
  alertsFailed: [],
};

let status: FeedStatus = { ...EMPTY, alertsFailed: [] };
let listeners: Listener[] = [];

function emit(): void {
  for (const listener of listeners) listener();
}

function sameAlerts(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function setStatus(patch: Partial<FeedStatus>): void {
  const next: FeedStatus = {
    mtaArrivalsDown: patch.mtaArrivalsDown ?? status.mtaArrivalsDown,
    mtaPositionsDown: patch.mtaPositionsDown ?? status.mtaPositionsDown,
    nycFerryLiveDown: patch.nycFerryLiveDown ?? status.nycFerryLiveDown,
    alertsFailed: patch.alertsFailed ?? status.alertsFailed,
  };
  if (
    next.mtaArrivalsDown === status.mtaArrivalsDown &&
    next.mtaPositionsDown === status.mtaPositionsDown &&
    next.nycFerryLiveDown === status.nycFerryLiveDown &&
    sameAlerts(next.alertsFailed, status.alertsFailed)
  ) {
    return;
  }
  status = next;
  emit();
}

export function subscribeFeedStatus(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

export function resetFeedStatus(): void {
  status = { ...EMPTY, alertsFailed: [] };
  emit();
}

export function noteStopMonitoring(
  rows: Iterable<StopMonitoringPayload | null | undefined>,
): void {
  let sawLive = false;
  let sawUnavailable = false;
  for (const row of rows) {
    if (!row) continue;
    if (row.live === "unavailable") sawUnavailable = true;
    else sawLive = true;
  }
  if (sawUnavailable) setStatus({ mtaArrivalsDown: true });
  else if (sawLive) setStatus({ mtaArrivalsDown: false });
}

export function noteVehicleFeed(feedStatus: string | undefined): void {
  if (feedStatus === "operator_failed") setStatus({ mtaPositionsDown: true });
  else if (feedStatus === "ok" || feedStatus == null) setStatus({ mtaPositionsDown: false });
}

export function noteNycFerryRealtime(
  realtime: "ok" | "unavailable" | "skipped" | undefined,
): void {
  if (realtime === "unavailable") setStatus({ nycFerryLiveDown: true });
  else if (realtime === "ok") setStatus({ nycFerryLiveDown: false });
}

export function noteAlertsPayload(payload: BusAlertsPayload): void {
  setStatus({ alertsFailed: [...(payload.failed ?? [])] });
}

function joinNames(ids: string[]): string {
  const names = ids.map((id) => {
    try {
      return getAgency(id).shortName;
    } catch {
      return id;
    }
  });
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/** Rider-facing feed messages, in the order they should appear. */
export function feedOutageMessages(): string[] {
  const messages: string[] = [];
  if (status.mtaArrivalsDown) {
    messages.push("Live MTA bus times are down. Showing the schedule.");
  } else if (status.mtaPositionsDown) {
    messages.push("Live bus locations are down. Arrival times still work.");
  }
  if (status.nycFerryLiveDown) {
    messages.push("Live NYC Ferry times are down. Showing the schedule.");
  }
  if (status.alertsFailed.length) {
    messages.push(`Couldn't load service alerts from ${joinNames(status.alertsFailed)}.`);
  }
  return messages;
}
