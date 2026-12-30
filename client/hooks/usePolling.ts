import { POLL_IDLE_TIERS_MS } from "../lib/adaptive-poll-schedule";
import { useAdaptivePolling } from "./useAdaptivePolling";

const INTERVAL_MS = POLL_IDLE_TIERS_MS[0];

export function usePolling(
  load: () => Promise<void>,
  deps: unknown[] = [],
  idleBackoff = true,
): { loading: boolean; error: string | null; refresh: () => void } {
  const { loading, error, refresh } = useAdaptivePolling(load, INTERVAL_MS, deps, idleBackoff);
  return { loading, error, refresh };
}