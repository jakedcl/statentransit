import { useRef } from "preact/hooks";
import { useAdaptivePolling } from "./useAdaptivePolling";

/** Visibility/freeze-aware setInterval replacement (no loading state). */
export function useAdaptiveInterval(
  fn: () => void,
  intervalMs: number,
  deps: unknown[] = [],
): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useAdaptivePolling(async () => {
    fnRef.current();
  }, intervalMs, deps);
}