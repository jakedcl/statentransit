import { sameRoute } from "./route-identity.ts";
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
  for (const alert of alerts) {
    const lines = alert.affectedLineRefs ?? [];
    const affects = lines.some((ref) => sameRoute(ref, routeShortName));
    if (!affects) continue;
    const text = `${alert.summary ?? ""} ${alert.description ?? ""}`;
    if (DETOUR_RE.test(text)) return true;
  }
  return false;
}