import { formatAlertSummaryForDisplay } from "./alert-display";
import type { ServiceAlert } from "./types";

const ONE_LINE_MAX = 16;

/** Preserve short labels. The sheet carries the full message for longer alerts. */
export function alertPillLabel(alerts: ServiceAlert[]): string {
  if (!alerts.length) return "Alert";
  if (alerts.length > 1) return `${alerts.length} alerts`;
  const raw = formatAlertSummaryForDisplay(alerts[0]!.summary)
    .replace(/;.*$/, "")
    .trim();
  return raw && raw.length <= ONE_LINE_MAX ? raw : "1 alert";
}