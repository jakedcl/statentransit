import { isDownloadingReporter } from "./error-reporting";

export const CHUNK_RELOAD_KEY_PREFIX = "st.chunkReload:";

/** True the first time this tab sees `version`; later calls stay false so a bad chunk cannot loop. */
export function consumeChunkReload(
  storage: Pick<Storage, "getItem" | "setItem">,
  version: string,
): boolean {
  const key = CHUNK_RELOAD_KEY_PREFIX + version;
  try {
    if (storage.getItem(key) === "1") return false;
    storage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

export function isChunkLoadError(reason: unknown): boolean {
  const message =
    reason instanceof Error
      ? reason.message
      : typeof reason === "string"
        ? reason
        : "";
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    message,
  );
}

/** After a deploy, a stale tab may ask for a hashed chunk that is gone. Reload once. */
export function reloadOnceForNewVersion(version: string): boolean {
  if (typeof sessionStorage === "undefined" || typeof location === "undefined") return false;
  if (!consumeChunkReload(sessionStorage, version)) return false;
  location.reload();
  return true;
}

export function currentClientVersion(): string {
  if (typeof document === "undefined") return "app";
  return document.querySelector('script[type="module"]')?.getAttribute("src") ?? "app";
}

export function installChunkReloadGuard(): void {
  if (typeof window === "undefined") return;
  const reload = () => {
    reloadOnceForNewVersion(currentClientVersion());
  };
  window.addEventListener("vite:preloadError", (event) => {
    if (isDownloadingReporter()) return;
    event.preventDefault();
    reload();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (!isChunkLoadError(event.reason)) return;
    event.preventDefault();
    reload();
  });
}
