import { useEffect, useState } from "preact/hooks";
import { STATIC_DATA_MANIFEST } from "@config/static-data-manifest";
import type { LiveBoardPayload } from "../lib/api";

/** Vehicle count for the welcome pill from hashed static JSON (same shape as `/api/live/board`). */
export function useWelcomeLiveBuses(): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const path = STATIC_DATA_MANIFEST.welcomeLiveBoard;
        const res = await fetch(path, {
          credentials: "same-origin",
          cache: "force-cache",
        });
        if (!res.ok) return;
        const data = (await res.json()) as LiveBoardPayload;
        if (cancelled || !Array.isArray(data.vehicles)) return;
        if (data.vehicles.length > 0) setCount(data.vehicles.length);
      } catch {
        /* offline or preview without static assets */
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  return count;
}