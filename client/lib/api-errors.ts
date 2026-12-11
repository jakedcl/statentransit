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
}

export function userMessageForApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.rateLimited) {
      return "You’re refreshing a lot at once. Live data will catch up in a moment.";
    }
    return "Couldn’t load live data. Try again in a moment.";
  }
  return error instanceof Error ? error.message : "Could not load data";
}

/** Delay the next poll after HTTP 429 using Retry-After (seconds). */
export function pollBackoffMs(error: unknown, defaultIntervalMs: number): number {
  if (error instanceof ApiError && error.rateLimited && error.retryAfterSeconds != null) {
    return Math.max(defaultIntervalMs, error.retryAfterSeconds * 1000);
  }
  return defaultIntervalMs;
}