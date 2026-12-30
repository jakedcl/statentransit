export class ApiError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | null;
  readonly body: unknown;

  constructor(
    message: string,
    status: number,
    opts?: { retryAfterSeconds?: number | null; body?: unknown },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = opts?.retryAfterSeconds ?? null;
    this.body = opts?.body;
  }

  get rateLimited(): boolean {
    return this.status === 429;
  }

  /** Cloudflare daily quota (1027), origin 5xx, or our API overloaded. */
  get serviceBusy(): boolean {
    return this.status === 429 || this.status === 503 || this.status >= 500;
  }
}

export const SIMBUS_BUSY_USER_MESSAGE =
  "SimBus is busy right now. Try again in a bit.";

export function userMessageForApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.serviceBusy || error.rateLimited) {
      return SIMBUS_BUSY_USER_MESSAGE;
    }
    return "Couldn’t load live data. Try again in a bit.";
  }
  return error instanceof Error ? error.message : "Could not load data";
}

/** Delay the next poll after HTTP 429 using Retry-After (seconds). */
export function pollBackoffMs(error: unknown, defaultIntervalMs: number): number {
  if (error instanceof ApiError && error.rateLimited && error.retryAfterSeconds != null) {
    return Math.max(defaultIntervalMs, error.retryAfterSeconds * 1000);
  }
  if (error instanceof ApiError && error.serviceBusy) {
    return Math.max(defaultIntervalMs, defaultIntervalMs * 2);
  }
  return defaultIntervalMs;
}

export function isNonJsonWorkerResponse(
  contentType: string | null,
  status: number,
): boolean {
  if (!contentType) return status >= 400;
  return !contentType.toLowerCase().includes("application/json");
}