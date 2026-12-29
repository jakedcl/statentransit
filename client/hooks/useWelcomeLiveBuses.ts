import { useEffect, useState } from "preact/hooks";

/** One lightweight vehicles poll for the welcome live pill (skipped when offline). */
export function useWelcomeLiveBuses(): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch("/api/vehicles", { credentials: "same-origin" });
        if (!res.ok) return;
        const data = (await res.json()) as { vehicles?: unknown[] };
        if (cancelled || !Array.isArray(data.vehicles)) return;
        if (data.vehicles.length > 0) setCount(data.vehicles.length);
      } catch {
        /* fixture/preview offline — hide the pill */
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  return count;
}