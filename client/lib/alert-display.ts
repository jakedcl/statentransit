import type { ServiceAlert } from "./types";

/** Collapse repeated MTA summary strings for alert UI (display only). */
export function dedupeAlertsBySummary(alerts: readonly ServiceAlert[]): ServiceAlert[] {
  const seen = new Set<string>();
  const out: ServiceAlert[] = [];
  for (const alert of alerts) {
    const key = alert.summary.replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(alert);
  }
  return out;
}