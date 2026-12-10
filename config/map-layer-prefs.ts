export const SHOW_INACTIVE_LINES_STORAGE_KEY = "statentransit.showInactiveLines";
export const SHOW_FAVORITES_ONLY_STORAGE_KEY = "statentransit.showFavoritesOnly";

function browserStorage(): { getItem(key: string): string | null; setItem(key: string, value: string): void } | null {
  try {
    const storage = (
      globalThis as {
        localStorage?: {
          getItem(key: string): string | null;
          setItem(key: string, value: string): void;
        };
      }
    ).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

/** Default OFF: idle lines are grey; ON shows faded route colors. */
export function readStoredShowInactiveLines(): boolean {
  return browserStorage()?.getItem(SHOW_INACTIVE_LINES_STORAGE_KEY) === "true";
}

export function persistShowInactiveLines(show: boolean): void {
  try {
    browserStorage()?.setItem(
      SHOW_INACTIVE_LINES_STORAGE_KEY,
      show ? "true" : "false",
    );
  } catch {
    /* ignore */
  }
}

export function readStoredShowFavoritesOnly(): boolean {
  return browserStorage()?.getItem(SHOW_FAVORITES_ONLY_STORAGE_KEY) === "true";
}

export function persistShowFavoritesOnly(show: boolean): void {
  try {
    browserStorage()?.setItem(
      SHOW_FAVORITES_ONLY_STORAGE_KEY,
      show ? "true" : "false",
    );
  } catch {
    /* ignore */
  }
}