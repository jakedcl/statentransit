import { useAdaptivePolling } from "./useAdaptivePolling";

export function useVisiblePolling(
  load: () => Promise<void>,
  intervalMs: number,
  deps: unknown[] = [],
): {
  loading: boolean;
  error: string | null;
  lastUpdated: number | null;
  refresh: () => void;
} {
  return useAdaptivePolling(load, intervalMs, deps);
}