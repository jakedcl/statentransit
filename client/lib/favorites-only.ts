import { useCallback } from "preact/hooks";
import { useScene } from "../shell/scene";

/** Map star “favorites only” mode. Lasts while the app is open; the favorite lines themselves are saved. */
export function useFavoritesOnly(): {
  active: boolean;
  set: (on: boolean) => void;
  toggle: () => void;
  clear: () => void;
} {
  const { showFavoritesOnly, setScene } = useScene();
  const set = useCallback(
    (on: boolean) => {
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