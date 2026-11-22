import type { ServiceAlert } from "./types";

const ONE_LINE_MAX = 16;

/** Label for a single-line alert pill (count or truncated summary). */
export function alertPillLabel(alerts: ServiceAlert[]): string {
  if (!alerts.length) return "Alert";
  if (alerts.length > 1) return `${alerts.length} alerts`;
  const raw = alerts[0]!.summary.replace(/\s+/g, " ").replace(/;.*$/, "").trim();
  if (!raw) return "1 alert";
  if (raw.length <= ONE_LINE_MAX) return raw;
  return `${raw.slice(0, ONE_LINE_MAX - 1)}…`;
}