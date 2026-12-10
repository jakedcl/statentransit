import { useEffect, useState } from "preact/hooks";
import { fetchGeocodeSearch, fetchStopSuggestions } from "./api";
import {
  mergeTripSuggestions,
  type TripPlannerSuggestion,
} from "./trip-suggestions";

/** Debounced stop + address suggestions for location pickers and trip fields. */
export function useLocationPickerSuggestions(query: string, enabled: boolean) {
  const [items, setItems] = useState<TripPlannerSuggestion[]>([]);
  const trimmed = query.trim();

  useEffect(() => {
    if (!enabled || trimmed.length < 2) {
      setItems([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const [stops, geo] = await Promise.all([
        fetchStopSuggestions(trimmed),
        fetchGeocodeSearch(trimmed),
      ]);
      if (!cancelled) {
        setItems(mergeTripSuggestions(trimmed, stops, geo.results, 8));
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, trimmed]);

  return items;
}