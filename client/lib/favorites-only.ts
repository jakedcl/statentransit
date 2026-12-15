import { useCallback } from "preact/hooks";
import { persistShowFavoritesOnly } from "@config/map-layer-prefs";
import { useScene } from "../shell/scene";

/** Map star “favorites only” mode; scene and localStorage stay in step. */
export function useFavoritesOnly(): {
  active: boolean;
  set: (on: boolean) => void;
  toggle: () => void;
  clear: () => void;
} {
  const { showFavoritesOnly, setScene } = useScene();
  const set = useCallback(
    (on: boolean) => {
      persistShowFavoritesOnly(on);
      setScene({ showFavoritesOnly: on });
    },
    [setScene],
  );
  const toggle = useCallback(() => set(!showFavoritesOnly), [showFavoritesOnly, set]);
  const clear = useCallback(() => {
    if (showFavoritesOnly) set(false);
  }, [showFavoritesOnly, set]);
  return { active: showFavoritesOnly, set, toggle, clear };
}