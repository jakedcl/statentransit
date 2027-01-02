import type { ErrorEvent, ExhaustiveDataCollection } from "@sentry/core";
import { SITE_HOSTS } from "./site-hosts.ts";

/**
 * Sentry settings shared by the browser and the Worker.
 *
 * Errors only: no tracing, replay, logs or breadcrumbs. Riders' coordinates and searches travel
 * in URLs, so every event goes through `scrubEvent` before it leaves.
 */

/** Public by design: it can only submit events, and it ships in the browser bundle. */
export const SENTRY_DSN =
  "https://f9be5633ccad6b6c0a403ab14f1ecd94@o4512544592429056.ingest.us.sentry.io/4512705675460608";

export const SENTRY_INGEST_ORIGIN = new URL(SENTRY_DSN).origin;

/** Only the live site reports, so local runs and tests never use the quota. */
export function shouldReportErrors(hostname: string): boolean {
  return SITE_HOSTS.has(hostname);
}

/**
 * The SDK collects all of this unless told not to. `Exhaustive` fails the typecheck when an
 * SDK update adds a category, so a new one can't switch itself on.
 */
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ["user-agent"] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  hostName: false,
  stackFrameVariables: false,
  frameContextLines: 0,
} satisfies ExhaustiveDataCollection;

/** Drops URL queries and fragments, email addresses, and anything that looks like a NYC coordinate. */
export function scrubText(text: string): string {
  return text
    .replace(/((?:https?:\/\/|\/)[^\s?#"'<>]*)[?#][^\s"'<>]*/g, "$1")
    .replace(/[^\s@"'<>:=,;()]+@[^\s@"'<>:=,;()]+\.[a-z]{2,}/gi, "[email]")
    .replace(/-?\b(?:4[01]|7[34])\.\d{3,}/g, "[coordinate]");
}

function scrubDeep<T>(value: T): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (Array.isArray(value)) return value.map(scrubDeep) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, scrubDeep(inner)]),
    ) as T;
  }
  return value;
}

/** `beforeSend` for both SDKs: keep what failed and where, drop who and what they typed. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  // An empty place stops Sentry from looking up a city from the connection.
  event.user = { geo: {} };
  delete event.extra;
  delete event.breadcrumbs;
  delete event.server_name;
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubText(event.transaction);
  if (event.exception) event.exception = scrubDeep(event.exception);
  if (event.request) {
    const userAgent = event.request.headers?.["User-Agent"];
    event.request = {
      ...(event.request.method ? { method: event.request.method } : {}),
      ...(event.request.url ? { url: scrubText(event.request.url) } : {}),
      ...(userAgent ? { headers: { "User-Agent": userAgent } } : {}),
    };
  }
  return event;
}
