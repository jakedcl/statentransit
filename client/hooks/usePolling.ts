import { useCallback, useEffect, useRef, useState } from "preact/hooks";

const INTERVAL_MS = 30_000;

export function usePolling(
  load: () => Promise<void>,
  deps: unknown[] = [],
): { loading: boolean; error: string | null; refresh: () => void } {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const run = useCallback(async () => {
    try {
      setError(null);
      await loadRef.current();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load data");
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