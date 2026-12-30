import { afterEach, describe, expect, it, vi } from "vitest";
import { rateLimitByIp } from "../src/security/rate-limit";

type Bucket = { count: number };

function makeMemoryCache() {
  const store = new Map<string, Response>();
  return {
    store,
    async match(req: Request): Promise<Response | undefined> {
      return store.get(req.url);
    },
    async put(req: Request, res: Response): Promise<void> {
      store.set(req.url, res.clone());
    },
  };
}

describe("rateLimitByIp", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("allows requests under the limit", async () => {
    const mem = makeMemoryCache();
    vi.stubGlobal("caches", { default: mem });

    const req = new Request("https://simbus.app/api/test", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    for (let i = 0; i < 5; i++) {
      const r = await rateLimitByIp(req, {
        limit: 5,
        windowSeconds: 60,
        namespace: "test",
      });
      expect(r.ok).toBe(true);
    }
    const blocked = await rateLimitByIp(req, {
      limit: 5,
      windowSeconds: 60,
      namespace: "test",
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("serializes concurrent increments so count matches sequential calls", async () => {
    const mem = makeMemoryCache();
    vi.stubGlobal("caches", { default: mem });

    const req = new Request("https://simbus.app/api/test", {
      headers: { "CF-Connecting-IP": "203.0.113.11" },
    });
    const opts = { limit: 100, windowSeconds: 60, namespace: "concurrent" };

    const results = await Promise.all(
      Array.from({ length: 20 }, () => rateLimitByIp(req, opts)),
    );
    expect(results.every((r) => r.ok)).toBe(true);

    const key = [...mem.store.keys()].find((k) => k.includes("concurrent"));
    expect(key).toBeDefined();
    const bucket = (await mem.store.get(key!)!.json()) as Bucket;
    expect(bucket.count).toBe(20);
  });

  it("charges cost in one shot for batch MTA gating", async () => {
    const mem = makeMemoryCache();
    vi.stubGlobal("caches", { default: mem });
    const req = new Request("https://simbus.app/api/stops/monitoring", {
      headers: { "CF-Connecting-IP": "203.0.113.12" },
    });
    const first = await rateLimitByIp(req, {
      limit: 180,
      windowSeconds: 60,
      namespace: "live/mta-nyct-sim",
      cost: 12,
    });
    expect(first.ok).toBe(true);
    const second = await rateLimitByIp(req, {
      limit: 180,
      windowSeconds: 60,
      namespace: "live/mta-nyct-sim",
      cost: 168,
    });
    expect(second.ok).toBe(true);
    const third = await rateLimitByIp(req, {
      limit: 180,
      windowSeconds: 60,
      namespace: "live/mta-nyct-sim",
      cost: 1,
    });
    expect(third.ok).toBe(false);
  });
});