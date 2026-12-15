import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStopMonitoring, JSON_FETCH_TIMEOUT_MS } from "../client/lib/api";

describe("JSON fetch timeout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests monitoring with an abort timeout", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const signal = init?.signal;
      expect(signal).toBeDefined();
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(JSON_FETCH_TIMEOUT_MS).toBeGreaterThan(0);
      throw new DOMException("The operation was aborted.", "TimeoutError");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchStopMonitoring("200535")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});