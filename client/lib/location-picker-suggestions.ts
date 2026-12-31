import { useEffect, useState } from "preact/hooks";
import { geocodeFocusForPlanner } from "@config/planner-suggestions";
import { fetchGeocodeSearch, fetchStopSuggestions } from "./api";
import {
  mergeTripSuggestions,
  type TripPlannerSuggestion,
  type PlannerSuggestionContext,
} from "./trip-suggestions";

export type TripSuggestionSearch = {
  items: TripPlannerSuggestion[];
  pending: boolean;
};

/** Debounced stop and address search. Queries under 2 characters do not fetch. */
export function useTripSuggestionSearch(
  query: string,
  enabled: boolean,
  context?: PlannerSuggestionContext,
  limit = 8,
): TripSuggestionSearch {
  const [items, setItems] = useState<TripPlannerSuggestion[]>([]);
  const [pending, setPending] = useState(false);
  const trimmed = query.trim();

  useEffect(() => {
    if (!enabled || trimmed.length < 2) {
      setItems([]);
      setPending(false);
      return;
    }
    let cancelled = false;
    setItems([]);
    setPending(true);
    const timer = window.setTimeout(async () => {
      const focus = context ? geocodeFocusForPlanner(context) : undefined;
      const [stops, geo] = await Promise.all([
        fetchStopSuggestions(trimmed),
        fetchGeocodeSearch(trimmed, focus),
      ]);
      if (!cancelled) {
        setItems(mergeTripSuggestions(trimmed, stops, geo.results, limit, context));
        setPending(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, trimmed, limit, context?.field, context?.origin?.lat, context?.origin?.lon]);

  return { items, pending };
}

/** Debounced stop + address suggestions for location pickers and trip fields. */
export function useLocationPickerSuggestions(
  query: string,
  enabled: boolean,
  context?: PlannerSuggestionContext,
) {
  return useTripSuggestionSearch(query, enabled, context).items;
}
