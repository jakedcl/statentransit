const DEFAULT_TTL_SECONDS = 25;

export type CachedFetchOptions = {
  /**
   * Seconds to keep serving a cached body after `ttlSeconds` while a refresh runs
   * in the background (`waitUntil` when available).
   */
  staleWhileRevalidateSeconds?: number;
};

function maxAgeFromCacheControl(header: string | null): number | null {
  if (!header) return null;
  const match = header.match(/max-age=(\d+)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

function staleCacheUrl(freshUrl: string): string {
  return `${freshUrl}#stale`;
}

const inflight = new Map<string, Promise<Response>>();

export type MatchCachedOptions = {
  allowStale?: boolean;
};

export async function matchCachedResponse(
  cacheKey: Request | string,
  opts?: MatchCachedOptions,
): Promise<Response | undefined> {
  const cache = caches.default;
  const request =
    typeof cacheKey === "string" ? new Request(cacheKey, { method: "GET" }) : cacheKey;
  const hit = await cache.match(request);
  if (hit) return hit;
  if (!opts?.allowStale) return undefined;
  const staleRequest =
    typeof cacheKey === "string"
      ? new Request(staleCacheUrl(cacheKey), { method: "GET" })
      : new Request(staleCacheUrl(request.url), { method: "GET" });
  return (await cache.match(staleRequest)) ?? undefined;
}

async function putCachedPair(
  cache: Cache,
  freshKey: Request,
  staleKey: Request,
  body: ArrayBuffer,
  status: number,
  freshTtl: number,
  staleTtl: number,
): Promise<Response> {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": `public, max-age=${freshTtl}`,
    "X-Cache": "MISS",
  });
  const fresh = new Response(body.slice(0), { status, headers });
  const staleHeaders = new Headers(headers);
  staleHeaders.set("Cache-Control", `public, max-age=${staleTtl}`);
  const stale = new Response(body.slice(0), { status, headers: staleHeaders });

  const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
  const put = Promise.all([cache.put(freshKey, fresh.clone()), cache.put(staleKey, stale.clone())]);
  if (ctx) ctx(put);
  else await put;

  return fresh;
}

export async function cachedFetch(
  request: Request,
  fetcher: () => Promise<Response>,
  ttlSeconds = DEFAULT_TTL_SECONDS,
  options?: CachedFetchOptions,
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const key = request.url;
  const staleKey = new Request(staleCacheUrl(key), { method: "GET" });
  const swr = options?.staleWhileRevalidateSeconds ?? 0;

  const cached = await cache.match(cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    return new Response(cached.body, { status: cached.status, headers });
  }

  const pending = inflight.get(key);
  if (pending) {
    const joined = await pending;
    return joined.clone();
  }

  const staleCached = swr > 0 ? await cache.match(staleKey) : undefined;

  const work = (async (): Promise<Response> => {
    const response = await fetcher();
    const body = await response.arrayBuffer();

    const freshTtl =
      maxAgeFromCacheControl(response.headers.get("Cache-Control")) ?? ttlSeconds;

    if (swr <= 0) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", `public, max-age=${freshTtl}`);
      headers.set("X-Cache", "MISS");
      const toCache = new Response(body.slice(0), {
        status: response.status,
        headers,
      });
      const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
      const put = cache.put(cacheKey, toCache.clone());
      if (ctx) ctx(put);
      else await put;
      return toCache;
    }

    const staleTtl = Math.max(freshTtl, freshTtl + swr);
    return putCachedPair(
      cache,
      cacheKey,
      staleKey,
      body,
      response.status,
      freshTtl,
      staleTtl,
    );
  })();

  if (staleCached) {
    const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
    inflight.set(key, work);
    const revalidate = work.finally(() => {
      inflight.delete(key);
    });
    if (ctx) {
      ctx(revalidate);
    } else {
      await revalidate;
    }
    const headers = new Headers(staleCached.headers);
    headers.set("X-Cache", "STALE");
    return new Response(staleCached.body, { status: staleCached.status, headers });
  }

  inflight.set(key, work);
  try {
    return await work;
  } finally {
    inflight.delete(key);
  }
}