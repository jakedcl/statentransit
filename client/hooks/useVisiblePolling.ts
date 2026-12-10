import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { pollBackoffMs, userMessageForApiError } from "../lib/api-errors";

export function useVisiblePolling(
  load: () => Promise<void>,
  intervalMs: number,
  deps: unknown[] = [],
): { loading: boolean; error: string | null; lastUpdated: number | null; refresh: () => void } {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const backoffUntil = useRef(0);

  const run = useCallback(async () => {
    if (Date.now() < backoffUntil.current) return;
    try {
      setError(null);
      await loadRef.current();
      setLastUpdated(Date.now());
      backoffUntil.current = 0;
    } catch (e) {
      setError(userMessageForApiError(e));
      backoffUntil.current = Date.now() + pollBackoffMs(e, intervalMs);
    } finally {
      setLoading(false);
    }
  }, [intervalMs]);

  const refresh = useCallback(() => {
    setLoading(true);
    void run();
  }, [run]);

  useEffect(() => {
    void run();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void run();
    }, intervalMs);

    const onVis = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [run, intervalMs, ...deps]);

  return { loading, error, lastUpdated, refresh };
}