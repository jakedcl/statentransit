import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import {
  isPollingSuspended,
  POLL_IDLE_STEP_MS,
  POLL_IDLE_TIERS_MS,
} from "../lib/adaptive-poll-schedule";
import { pollBackoffMs, userMessageForApiError } from "../lib/api-errors";

export type AdaptivePollingResult = {
  loading: boolean;
  error: string | null;
  lastUpdated: number | null;
  refresh: () => void;
};

function idleTiersForBase(baseMs: number): number[] {
  if (baseMs === POLL_IDLE_TIERS_MS[0]) return [...POLL_IDLE_TIERS_MS];
  return [baseMs, baseMs * 2, baseMs * 4];
}

/**
 * Shared poll scheduler: pauses when hidden/frozen, immediate refresh when visible,
 * backs off after idle time on visible tabs, snaps back on user interaction.
 */
export function useAdaptivePolling(
  load: () => Promise<void>,
  baseIntervalMs: number = POLL_IDLE_TIERS_MS[0],
  deps: unknown[] = [],
  /** False keeps the base rate with no touches, for a rider watching for their stop. */
  idleBackoff = true,
): AdaptivePollingResult {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const idleBackoffRef = useRef(idleBackoff);
  idleBackoffRef.current = idleBackoff;

  const backoffUntil = useRef(0);
  const mounted = useRef(false);
  const frozenRef = useRef(false);
  const idleTierRef = useRef(0);
  const lastInteractionRef = useRef(Date.now());
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const intervalMs = useCallback(() => {
    const tiers = idleTiersForBase(baseIntervalMs);
    return tiers[Math.min(idleTierRef.current, tiers.length - 1)] ?? baseIntervalMs;
  }, [baseIntervalMs]);

  const run = useCallback(async () => {
    if (isPollingSuspended() || frozenRef.current) return;
    if (Date.now() < backoffUntil.current) return;
    try {
      setError(null);
      await loadRef.current();
      setLastUpdated(Date.now());
      backoffUntil.current = 0;
    } catch (e) {
      setError(userMessageForApiError(e));
      backoffUntil.current = Date.now() + pollBackoffMs(e, intervalMs());
    } finally {
      setLoading(false);
    }
  }, [intervalMs]);

  const scheduleNext = useCallback(() => {
    clearTimer();
    if (!mounted.current || !baseIntervalMs || isPollingSuspended() || frozenRef.current) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void run().finally(scheduleNext);
    }, intervalMs());
  }, [clearTimer, intervalMs, run]);

  const refresh = useCallback(() => {
    setLoading(true);
    idleTierRef.current = 0;
    lastInteractionRef.current = Date.now();
    clearTimer();
    void run().finally(scheduleNext);
  }, [clearTimer, run, scheduleNext]);

  useEffect(() => {
    mounted.current = true;
    const onInteraction = () => {
      lastInteractionRef.current = Date.now();
      if (idleTierRef.current !== 0) {
        idleTierRef.current = 0;
        scheduleNext();
      }
    };
    window.addEventListener("pointerdown", onInteraction, { passive: true });
    window.addEventListener("keydown", onInteraction);
    window.addEventListener("touchstart", onInteraction, { passive: true });

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void run().finally(scheduleNext);
      } else {
        clearTimer();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onVisibility);

    const onFreeze = () => {
      frozenRef.current = true;
      clearTimer();
    };
    const onResume = () => {
      frozenRef.current = false;
      if (document.visibilityState === "visible") {
        void run().finally(scheduleNext);
      }
    };
    document.addEventListener("freeze", onFreeze);
    document.addEventListener("resume", onResume);

    const idleCheck = window.setInterval(() => {
      if (isPollingSuspended() || frozenRef.current) return;
      const idleFor = Date.now() - lastInteractionRef.current;
      const maxTier = idleTiersForBase(baseIntervalMs).length - 1;
      const steps = idleBackoffRef.current
        ? Math.min(maxTier, Math.floor(idleFor / POLL_IDLE_STEP_MS))
        : 0;
      if (steps !== idleTierRef.current) {
        idleTierRef.current = steps;
        scheduleNext();
      }
    }, 30_000);

    setLoading(true);
    void run().finally(scheduleNext);

    return () => {
      mounted.current = false;
      clearTimer();
      window.clearInterval(idleCheck);
      window.removeEventListener("pointerdown", onInteraction);
      window.removeEventListener("keydown", onInteraction);
      window.removeEventListener("touchstart", onInteraction);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onVisibility);
      document.removeEventListener("freeze", onFreeze);
      document.removeEventListener("resume", onResume);
    };
  }, [run, scheduleNext, clearTimer, baseIntervalMs, ...deps]);

  return { loading, error, lastUpdated, refresh };
}