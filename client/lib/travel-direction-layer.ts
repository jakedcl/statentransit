import { useCallback } from "preact/hooks";
import {
  travelDirectionFilterActive,
  travelDirectionFilterLabel,
  type TravelDirectionFilter,
} from "@config/travel-direction-filter";
import { useScene, type SceneState } from "../shell/scene";

/** Map direction choices, in the order tapping the map's direction button steps through them. */
export const MAP_DIRECTION_FILTERS = [
  "all",
  "to_manhattan",
  "to_staten_island",
] as const satisfies readonly TravelDirectionFilter[];

export function nextMapDirection(current: TravelDirectionFilter): TravelDirectionFilter {
  const i = MAP_DIRECTION_FILTERS.indexOf(current);
  return MAP_DIRECTION_FILTERS[(i + 1) % MAP_DIRECTION_FILTERS.length]!;
}

/**
 * The direction the map shows: the open page's own, else the rider's filter. A planned trip has
 * its own direction, so nothing is filtered under it (its ride line comes from these shapes).
 */
export function mapDirectionFilter(
  scene: Pick<SceneState, "pageDirection" | "travelDirectionFilter" | "trip">,
): TravelDirectionFilter {
  if (scene.trip) return "all";
  return scene.pageDirection ?? scene.travelDirectionFilter;
}

/** Read and change the travel-direction filter. Lasts while the app is open. */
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