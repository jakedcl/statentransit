import { useCallback } from "preact/hooks";
import {
  persistTravelDirectionFilter,
  travelDirectionFilterActive,
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useScene, type SceneState } from "../shell/scene";

/** Map bar direction choices, in order; exactly one is always lit. */
export const MAP_DIRECTION_FILTERS = [
  "all",
  "to_manhattan",
  "to_staten_island",
] as const satisfies readonly TravelDirectionFilter[];

/** The direction the map shows: the open line page's own choice, else the saved filter. */
export function mapDirectionFilter(
  scene: Pick<SceneState, "routeDirection" | "travelDirectionFilter">,
): TravelDirectionFilter {
  return scene.routeDirection ?? scene.travelDirectionFilter;
}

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