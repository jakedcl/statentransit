import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cachedFetch, matchCachedResponse } from "../src/mta/cache";

describe("matchCachedResponse", () => {
  const stored = new Map<string, Response>();
  const match = vi.fn(async (request: Request) => stored.get(request.url)?.clone());
  const put = vi.fn(async (request: Request, response: Response) => {
    stored.set(request.url, response.clone());
  });

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("caches", { default: { match, put } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns undefined before a value is cached", async () => {
    const key = "https://statentransit.internal/demo";
    expect(await matchCachedResponse(key)).toBeUndefined();
  });

  it("sees entries written by cachedFetch", async () => {
    const key = "https://statentransit.internal/demo";
    await cachedFetch(new Request(key), async () => new Response("ok"));
    const hit = await matchCachedResponse(key);
    expect(hit?.headers.get("X-Cache")).toBe("MISS");
  });
});