import type { Context } from "hono";
import {
  DATA_COLLECTION,
  SENTRY_DSN,
  scrubEvent,
  scrubText,
  shouldReportErrors,
} from "../config/error-reporting";
import type { AppEnv } from "./routes/api";

/** Each isolate sends the same error at most once a minute, so an outage can't drain the quota. */
const REPEAT_MS = 60_000;
const lastSent = new Map<string, number>();

function sentRecently(error: unknown, now: number): boolean {
  const key = String(error);
  const last = lastSent.get(key);
  if (last !== undefined && now - last < REPEAT_MS) return true;
  if (lastSent.size >= 100) lastSent.clear();
  lastSent.set(key, now);
  return false;
}

/**
 * Sentry's usual Worker wrapper runs on every request and needs `nodejs_compat`. With 10 ms of
 * CPU per request, this loads the plain client only once something has already failed.
 */
async function send(error: unknown, method: string, url: string): Promise<void> {
  const [core, server] = await Promise.all([
    import("@sentry/core"),
    import("@sentry/core/server"),
  ]);
  const client = new server.ServerRuntimeClient({
    dsn: SENTRY_DSN,
    environment: "production",
    platform: "javascript",
    runtime: { name: "cloudflare" },
    dataCollection: DATA_COLLECTION,
    integrations: [core.linkedErrorsIntegration()],
    stackParser: core.createStackParser(server.nodeStackLineParser()),
    transport: (options) =>
      core.createTransport(options, async (request) => {
        const response = await fetch(options.url, {
          method: "POST",
          headers: options.headers,
          body: request.body as BodyInit,
        });
        await response.body?.cancel();
        return { statusCode: response.status };
      }),
    beforeSend: scrubEvent,
    // Without this, Sentry saves the sender's IP. The browser SDK sets it from `userInfo: false`.
    _metadata: { sdk: { settings: { infer_ip: "never" } } },
  });
  client.init();
  const scope = new core.Scope();
  scope.setTag("side", "worker");
  scope.addEventProcessor((event) => ({
    ...event,
    transaction: `${method} ${new URL(url).pathname}`,
    request: { method, url },
  }));
  client.captureException(error, undefined, scope);
  await client.flush(2_000);
}

/** Reports in the background. Never throws, and never delays the response. */
export function reportWorkerError(c: Context<AppEnv>, error: unknown): void {
  try {
    if (!shouldReportErrors(new URL(c.req.url).hostname)) return;
    if (sentRecently(error, Date.now())) return;
    c.executionCtx.waitUntil(
      send(error, c.req.method, c.req.url).catch((e: unknown) =>
        console.warn("error report not sent", scrubText(String(e))),
      ),
    );
  } catch {
    // No execution context (unit tests).
  }
}

/** Hono's default error response, plus a report. */
export function handleWorkerError(error: Error, c: Context<AppEnv>): Response {
  if ("getResponse" in error && typeof error.getResponse === "function") {
    return error.getResponse() as Response;
  }
  console.error(error);
  reportWorkerError(c, error);
  return c.text("Internal Server Error", 500);
}
