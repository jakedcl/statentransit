export type RouteAlertLike = {
  summary?: string;
  description?: string;
  affectedLineRefs?: string[];
};

const DETOUR_RE =
  /\b(detour(?:s|ed|ing)?|reroute|re-?route|divert(?:ed|ing)?|buses\s+(?:are\s+)?not\s+stopping|stop(?:s)?\s+(?:is|are)\s+(?:closed|skipped)|skip(?:ping)?\s+stops?)\b/i;

/** When true, hide scheduled-only backup rows for `routeShortName` at this stop. */
export function shouldSuppressScheduledForRoute(
  alerts: readonly RouteAlertLike[],
  routeShortName: string,
): boolean {
  const needle = routeShortName.trim().toUpperCase();
  const lineNeedle = `_${needle}`;
  for (const alert of alerts) {
    const lines = alert.affectedLineRefs ?? [];
    const affects = lines.some(
      (ref) =>
        ref.toUpperCase().includes(lineNeedle) ||
        ref.toUpperCase().endsWith(`_${needle}`) ||
        ref.toUpperCase() === needle,
    );
    if (!affects) continue;
    const text = `${alert.summary ?? ""} ${alert.description ?? ""}`;
    if (DETOUR_RE.test(text)) return true;
  }
  return false;
}