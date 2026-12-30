type Bucket = { count: number };

const bucketChains = new Map<string, Promise<unknown>>();

/** Serialize updates per cache key within one isolate (Cache API has no CAS). */
function withBucketLock<T>(cacheKey: string, fn: () => Promise<T>): Promise<T> {
  const prev = bucketChains.get(cacheKey) ?? Promise.resolve();
  const run = prev
    .catch(() => undefined)
    .then(() => fn());
  bucketChains.set(
    cacheKey,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

export function retryAfterSeconds(
  limited: { ok: false; retryAfter: number },
): number {
  return Math.max(1, Math.ceil(limited.retryAfter));
}

export async function rateLimitByIp(
  request: Request,
  opts: { limit: number; windowSeconds: number; namespace: string; cost?: number },
): Promise<{ ok: true } | { ok: false; retryAfter: number }> {
  const ip =
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "unknown";
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % opts.windowSeconds);
  const cacheKey = `https://statentransit.internal/ratelimit/${opts.namespace}/${ip}/${windowStart}`;

  return withBucketLock(cacheKey, async () => {
    const cacheRequest = new Request(cacheKey);
    const cache = caches.default;
    const prior = await cache.match(cacheRequest);
    let bucket: Bucket = { count: 0 };
    if (prior) {
      try {
        bucket = (await prior.json()) as Bucket;
      } catch {
        bucket = { count: 0 };
      }
    }

    const cost = Math.max(0, Math.floor(opts.cost ?? 1));
    if (cost === 0) {
      return { ok: true as const };
    }
    bucket.count += cost;
    if (bucket.count > opts.limit) {
      return {
        ok: false as const,
        retryAfter: opts.windowSeconds - (now - windowStart),
      };
    }

    await cache.put(
      cacheRequest,
      new Response(JSON.stringify(bucket), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `max-age=${opts.windowSeconds}`,
        },
      }),
    );

    return { ok: true as const };
  });
}