import { sameRoute } from "@config/route-identity";
import type { ServiceAlert } from "./types";

/** Normalize alert summary for display-time dedupe (whitespace + punctuation spacing). */
/** Human-readable spacing for alert summaries shown in the UI. */
export function formatAlertSummaryForDisplay(summary: string): string {
  return normalizeAlertSummaryForDedupe(summary);
}

export function normalizeAlertSummaryForDedupe(summary: string): string {
  return summary
    .replace(/\s+/g, " ")
    .replace(/([;,])\s*/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Collapse repeated MTA summary strings for alert UI (display only). */
export function dedupeAlertsBySummary(alerts: readonly ServiceAlert[]): ServiceAlert[] {
  const seen = new Set<string>();
  const out: ServiceAlert[] = [];
  for (const alert of alerts) {
    const key = normalizeAlertSummaryForDedupe(alert.summary);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(alert);
  }
  return out;
}

export function alertsForLines(alerts: ServiceAlert[], lines?: string[]): ServiceAlert[] {
  if (!lines?.length) return alerts;
  return alerts.filter((alert) =>
    alert.affectedLineRefs.some((ref) => lines.some((line) => sameRoute(ref, line))),
  );
}
