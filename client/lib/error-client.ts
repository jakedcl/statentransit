import {
  captureException,
  dedupeIntegration,
  eventFiltersIntegration,
  globalHandlersIntegration,
  httpContextIntegration,
  init,
  linkedErrorsIntegration,
} from "@sentry/browser";
import { DATA_COLLECTION, SENTRY_DSN, scrubEvent } from "@config/error-reporting";

/** One broken page in a loop shouldn't use up the month's quota. */
const MAX_EVENTS_PER_PAGE = 10;

/** Lost signal, closed tabs and a harmless browser warning: not bugs. */
const IGNORED = [
  /^(TypeError: )?Failed to fetch( \(.*\))?$/,
  /^(TypeError: )?Load failed( \(.*\))?$/,
  /^(TypeError: )?NetworkError when attempting to fetch resource\.?( \(.*\))?$/,
  /^(TypeError: )?The (Internet connection appears to be offline|network connection was lost)\.?$/,
  /^AbortError\b/,
  /^ResizeObserver loop/,
];

export function startSentry(): (error: unknown) => void {
  let sent = 0;
  init({
    dsn: SENTRY_DSN,
    environment: "production",
    initialScope: { tags: { side: "browser" } },
    dataCollection: DATA_COLLECTION,
    // The defaults also record clicks, requests and visits. This list is errors only.
    defaultIntegrations: false,
    integrations: [
      eventFiltersIntegration(),
      globalHandlersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      httpContextIntegration(),
    ],
    ignoreErrors: IGNORED,
    denyUrls: [/^(chrome|moz|safari|safari-web)-extension:/],
    beforeSend: (event) => (++sent > MAX_EVENTS_PER_PAGE ? null : scrubEvent(event)),
  });
  return (error) => void captureException(error);
}
