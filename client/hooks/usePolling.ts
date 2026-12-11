import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { pollBackoffMs, userMessageForApiError } from "../lib/api-errors";

const INTERVAL_MS = 30_000;

export function usePolling(
  load: () => Promise<void>,
  deps: unknown[] = [],
): { loading: boolean; error: string | null; refresh: () => void } {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const backoffUntil = useRef(0);

  const run = useCallback(async () => {
    if (Date.now() < backoffUntil.current) return;
    try {
      setError(null);
      await loadRef.current();
      backoffUntil.current = 0;
    } catch (e) {
      setError(userMessageForApiError(e));
      backoffUntil.current = Date.now() + pollBackoffMs(e, INTERVAL_MS);
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    void run();
  }, [run]);

  useEffect(() => {
    void run();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void run();
    }, INTERVAL_MS);

    const onFocus = () => void run();
    const onVis = () => {
      if (document.visibilityState === "visible") void run();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [run, ...deps]);

  return { loading, error, refresh };
}