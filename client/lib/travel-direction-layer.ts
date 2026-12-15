import { useCallback } from "preact/hooks";
import {
  persistTravelDirectionFilter,
  travelDirectionFilterActive,
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useScene } from "../shell/scene";

/** Read and change the Layers travel-direction filter; scene and localStorage stay in step. */
export function useTravelDirectionFilter(): {
  filter: TravelDirectionFilter;
  active: boolean;
  label: string;
  set: (filter: TravelDirectionFilter) => void;
  clear: () => void;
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
  return {
    filter: travelDirectionFilter,
    active: travelDirectionFilterActive(travelDirectionFilter),
    label: travelDirectionFilterLabel(travelDirectionFilter),
    set,
    clear,
  };
}