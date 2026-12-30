/** Base map/arrivals poll (30s); idle backoff steps to 60s then 120s. */
export const POLL_BASE_MS = 30_000;
export const POLL_IDLE_TIERS_MS = [POLL_BASE_MS, 60_000, 120_000] as const;
/** No pointer/keyboard/touch while visible for this long before the first backoff step. */
export const POLL_IDLE_STEP_MS = 3 * 60_000;

export type PageLifecycleState = "active" | "frozen" | "terminated" | "discarded";

export function readPageLifecycleState(): PageLifecycleState {
  const nav = document as Document & { wasDiscarded?: boolean };
  if (nav.wasDiscarded) return "discarded";
  const extended = document as Document & {
    freeze?: Event;
    prerendering?: boolean;
  };
  void extended;
  return "active";
}

export function isPollingSuspended(): boolean {
  if (typeof document === "undefined") return true;
  if (document.visibilityState !== "visible") return true;
  return false;
}