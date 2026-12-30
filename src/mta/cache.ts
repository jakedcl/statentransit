const DEFAULT_TTL_SECONDS = 25;

/** Sent to browsers for live MTA-backed JSON (edge cache TTL stays on stored responses). */
export const BROWSER_CACHE_LIVE = "private, no-store";

export type CachedFetchOptions = {
  /**
   * Seconds to keep serving a cached body after `ttlSeconds` while a refresh runs
   * in the background (`waitUntil` when available).
   */
  staleWhileRevalidateSeconds?: number;
  waitUntil?: (work: Promise<unknown>) => void;
  /** An isolate can already have a stale copy even if the edge evicted it. */
  staleFallback?: Response;
  onStore?: (response: Response, body: ArrayBuffer) => void;
  /** Skip the cache read: the caller just looked and found nothing. */
  knownMiss?: boolean;
  /** Overrides Cache-Control on responses returned to the client. */
  browserCacheControl?: string;
};

function withBrowserCacheControl(
  response: Response,
  browserCacheControl?: string,
): Response {
  if (!browserCacheControl) return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", browserCacheControl);
  return new Response(response.body, { status: response.status, headers });
}

function maxAgeFromCacheControl(header: string | null): number | null {
  if (!header) return null;
  const match = header.match(/max-age=(\d+)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

function staleCacheUrl(freshUrl: string): string {
  // HTTP caches can ignore fragments. Keep the two TTLs on distinct keys.
  const url = new URL(freshUrl);
  url.searchParams.set("__stale", "1");
  return url.href;
}

/**
 * When a background refresh started, per key. Times only, never the promise: Workers forbids one
 * request from using another's fetch or response, and a promise left by a request that ended
 * never settles, so sharing it returned 500s until the isolate was replaced.
 */
const refreshStartedAt = new Map<string, number>();
/** Longer than any upstream timeout; after this a refresh is presumed dead and may be retried. */
const REFRESH_CLAIM_MS = 30_000;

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

  const cached = options?.knownMiss ? undefined : await cache.match(cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
  return withBrowserCacheControl(
      new Response(cached.body, { status: cached.status, headers }),
      options?.browserCacheControl,
    );
  }

  const stale = options?.staleFallback ?? (swr > 0 ? await cache.match(staleKey) : undefined);

  const refresh = async () => {
    const response = await fetcher();
    if (!response.ok || response.headers.get("Cache-Control")?.includes("no-store")) {
      return response;
    }
    const body = await response.arrayBuffer();
    const ttl = maxAgeFromCacheControl(response.headers.get("Cache-Control")) ?? ttlSeconds;
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", `public, max-age=${ttl}`);
    headers.set("X-Cache", "MISS");
    const fresh = new Response(body, { status: response.status, headers });
    options?.onStore?.(fresh, body);
    const writes = [cache.put(cacheKey, fresh.clone())];
    if (swr > 0) {
      headers.set("Cache-Control", `public, max-age=${ttl + swr}`);
      writes.push(cache.put(staleKey, new Response(body.slice(0), { headers })));
    }
    // A failed cache write must not lose an answer we already have.
    await Promise.allSettled(writes);
    return fresh;
  };

  // Nothing to show yet: every request fetches for itself, even when another is already fetching.
  if (!stale) {
    return withBrowserCacheControl(await refresh(), options?.browserCacheControl);
  }

  const startedAt = refreshStartedAt.get(key);
  if (startedAt === undefined || Date.now() - startedAt >= REFRESH_CLAIM_MS) {
    refreshStartedAt.set(key, Date.now());
    const background = refresh()
      .catch(() => undefined)
      .finally(() => refreshStartedAt.delete(key));
    if (options?.waitUntil) options.waitUntil(background);
    else await background;
  }
  const headers = new Headers(stale.headers);
  if (!options?.staleFallback) headers.set("X-Cache", "STALE");
  headers.set("Cache-Control", "no-store");
  return withBrowserCacheControl(
    new Response(stale.body, { status: stale.status, headers }),
    options?.browserCacheControl,
  );
}
