import { useCallback } from "preact/hooks";
import {
  lineFilterActive,
  sameLineFilter,
  toggleLineFilterRoute,
} from "@config/line-filter";
import { useScene } from "../shell/scene";

/** The one way to read and change the line filter. Lasts while the app is open. */
export function useLineFilter(): {
  filter: string[];
  active: boolean;
  set: (routes: string[]) => void;
  toggle: (route: string) => void;
  clear: () => void;
} {
  const { lineFilter, setScene } = useScene();
  const set = useCallback(
    (routes: string[]) => {
      setScene({ lineFilter: routes });
    },
    [setScene],
  );
  const toggle = useCallback(
    (route: string) => set(toggleLineFilterRoute(lineFilter, route)),
    [lineFilter, set],
  );
  const clear = useCallback(() => {
    if (!sameLineFilter(lineFilter, [])) set([]);
  }, [lineFilter, set]);
  return { filter: lineFilter, active: lineFilterActive(lineFilter), set, toggle, clear };
}
