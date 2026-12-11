import { describe, expect, it } from "vitest";
import { ApiError, pollBackoffMs, userMessageForApiError } from "../client/lib/api-errors";

describe("api client backoff", () => {
  it("backs off longer when Retry-After is present on 429", () => {
    const err = new ApiError("rate_limited", 429, { retryAfterSeconds: 45 });
    expect(pollBackoffMs(err, 30_000)).toBe(45_000);
  });

  it("uses the poll interval for non-rate-limit errors", () => {
    expect(pollBackoffMs(new Error("nope"), 30_000)).toBe(30_000);
  });

  it("never surfaces raw API status codes to users", () => {
    expect(userMessageForApiError(new ApiError("API 429", 429))).toMatch(/moment/i);
    expect(userMessageForApiError(new ApiError("API 500", 500))).not.toMatch(/API 500/);
  });
});