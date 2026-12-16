import { useCallback } from "preact/hooks";
import {
  persistTravelDirectionFilter,
  travelDirectionFilterActive,
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useScene } from "../shell/scene";

/** Map bar direction pills (mutually exclusive; neither selected means “all”). */
export const MAP_DIRECTION_PILL_FILTERS = [
  "to_manhattan",
  "to_staten_island",
] as const satisfies readonly Exclude<TravelDirectionFilter, "all">[];

/** Tap an active pill to clear back to all; tap the other to switch. */
export function nextTravelDirectionAfterPillTap(
  current: TravelDirectionFilter,
  pill: Exclude<TravelDirectionFilter, "all">,
): TravelDirectionFilter {
  return current === pill ? "all" : pill;
}

/** Read and change the Layers travel-direction filter; scene and localStorage stay in step. */
export function useTravelDirectionFilter(): {
  filter: TravelDirectionFilter;
  active: boolean;
  label: string;
  set: (filter: TravelDirectionFilter) => void;
  clear: () => void;
  tapPill: (pill: Exclude<TravelDirectionFilter, "all">) => void;
} {
  const { travelDirectionFilter, setScene } = useScene();
  const set = useCallback(
    (filter: TravelDirectionFilter) => {
      persistTravelDirectionFilter(filter);
      setScene({ travelDirectionFilter: filter });
    },
    [setScene],
  );
  const clear = useCallback(() => {
    if (travelDirectionFilterActive(travelDirectionFilter)) set("all");
  }, [travelDirectionFilter, set]);
  const tapPill = useCallback(
    (pill: Exclude<TravelDirectionFilter, "all">) => {
      set(nextTravelDirectionAfterPillTap(travelDirectionFilter, pill));
    },
    [travelDirectionFilter, set],
  );
  return {
    filter: travelDirectionFilter,
    active: travelDirectionFilterActive(travelDirectionFilter),
    label: travelDirectionFilterLabel(travelDirectionFilter),
    set,
    clear,
    tapPill,
  };
}