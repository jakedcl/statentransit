import { shouldReportErrors } from "@config/error-reporting";

/**
 * Catches errors from the first moment, but downloads Sentry only after the first screen
 * (or at the first error, if that comes sooner).
 */

const LOAD_AFTER_MS = 5_000;
const MAX_WAITING = 10;

const waiting: unknown[] = [];
let send: ((error: unknown) => void) | null = null;
let loading = false;
let downloading = false;

/** An ad blocker may block this download. The app is fine without it, so don't reload for it. */
export function isDownloadingReporter(): boolean {
  return downloading;
}

const onError = (event: ErrorEvent) => {
  if (event.error) reportError(event.error);
};
const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason);

async function load(): Promise<void> {
  if (loading) return;
  loading = true;
  downloading = true;
  try {
    const sentry = await import("./error-client");
    // Sentry listens for uncaught errors itself from here on.
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    send = sentry.startSentry();
    for (const error of waiting.splice(0)) send(error);
  } catch {
    // Offline or blocked. Reporting must never cause an error of its own.
  } finally {
    downloading = false;
  }
}

/** For errors the app catches itself, such as in `ErrorBoundary`. */
export function reportError(error: unknown): void {
  if (!shouldReportErrors(window.location.hostname)) return;
  if (send) {
    send(error);
    return;
  }
  if (waiting.length < MAX_WAITING) waiting.push(error);
  void load();
}

export function startErrorReporting(): void {
  if (!shouldReportErrors(window.location.hostname)) return;
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  window.setTimeout(() => void load(), LOAD_AFTER_MS);
}
