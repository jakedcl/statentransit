export const SHOW_INACTIVE_LINES_STORAGE_KEY = "statentransit.showInactiveLines";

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

/** Default OFF: inactive routes are hidden until the user opts in. */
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