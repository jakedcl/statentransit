import { useEffect, useState } from "preact/hooks";
import { fetchNetworkVehicles } from "../lib/api";

/** SIM buses in the live feed right now; `null` while loading, or when the feed is down or empty. */
export function useWelcomeLiveBuses(): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchNetworkVehicles()
      .then((feed) => {
        if (cancelled || feed.error || feed.feedStatus === "operator_failed") return;
        if (feed.vehicles.length > 0) setCount(feed.vehicles.length);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return count;
}
