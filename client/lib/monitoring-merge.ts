import type { StopMonitoringPayload } from "./types";

export type MonitoringMap = Partial<Record<string, StopMonitoringPayload | null>>;

/** Merge a monitoring batch; optional keep prior rows when a stop returns `null`. */
export function mergeMonitoringBatch(
  previous: MonitoringMap,
  batch: Record<string, StopMonitoringPayload | null>,
  options?: { retainExistingOnNull?: boolean },
): MonitoringMap {
  const retain = options?.retainExistingOnNull ?? false;
  const merged: MonitoringMap = { ...previous };
  for (const [stopId, value] of Object.entries(batch)) {
    if (retain && value === null && previous[stopId] != null) {
      continue;
    }
    merged[stopId] = value;
  }
  return merged;
}