import { useEffect, useMemo, useState } from "preact/hooks";

export const ROUTE_FAVORITES_KEY = "st.favoriteRoutes";
export const MAX_ROUTE_FAVORITES = 40;

export function parseRouteFavorites(raw: string | null): string[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of data) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= MAX_ROUTE_FAVORITES) break;
  }
  return out;
}

export function isRouteFavorite(routes: readonly string[], route: string): boolean {
  return routes.includes(route);
}

export function addRouteFavorite(routes: string[], route: string): string[] {
  const rest = routes.filter((r) => r !== route);
  return [route, ...rest].slice(0, MAX_ROUTE_FAVORITES);
}

export function removeRouteFavorite(routes: string[], route: string): string[] {
  return routes.filter((r) => r !== route);
}

export function toggleRouteFavorite(routes: string[], route: string): string[] {
  return isRouteFavorite(routes, route)
    ? removeRouteFavorite(routes, route)
    : addRouteFavorite(routes, route);
}

export function sortRoutesFavoritesFirst<T extends string>(
  routes: readonly T[],
  favorites: ReadonlySet<string>,
): T[] {
  if (!favorites.size) return [...routes];
  const fav: T[] = [];
  const rest: T[] = [];
  for (const route of routes) {
    (favorites.has(route) ? fav : rest).push(route);
  }
  return [...fav, ...rest];
}

export function readRouteFavorites(): string[] {
  try {
    return parseRouteFavorites(localStorage.getItem(ROUTE_FAVORITES_KEY));
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();

function writeRouteFavorites(routes: string[]) {
  try {
    localStorage.setItem(ROUTE_FAVORITES_KEY, JSON.stringify(routes));
  } catch {
    /* storage full or blocked */
  }
  for (const fn of listeners) fn();
}

export function setRouteFavorite(route: string, on: boolean) {
  const current = readRouteFavorites();
  writeRouteFavorites(
    on ? addRouteFavorite(current, route) : removeRouteFavorite(current, route),
  );
}

export function toggleFavoriteRoute(route: string) {
  writeRouteFavorites(toggleRouteFavorite(readRouteFavorites(), route));
}

export function subscribeRouteFavorites(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === ROUTE_FAVORITES_KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function useRouteFavorites(): {
  favorites: string[];
  favoriteSet: ReadonlySet<string>;
  isFavorite: (route: string) => boolean;
  toggle: (route: string) => void;
  setFavorite: (route: string, on: boolean) => void;
} {
  const [favorites, setFavorites] = useState<string[]>(readRouteFavorites);
  useEffect(() => {
    const sync = () => setFavorites(readRouteFavorites());
    sync();
    return subscribeRouteFavorites(sync);
  }, []);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  return {
    favorites,
    favoriteSet,
    isFavorite: (route) => isRouteFavorite(favorites, route),
    toggle: toggleFavoriteRoute,
    setFavorite: setRouteFavorite,
  };
}
