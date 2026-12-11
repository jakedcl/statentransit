const DEFAULT_TTL_SECONDS = 25;

function maxAgeFromCacheControl(header: string | null): number | null {
  if (!header) return null;
  const match = header.match(/max-age=(\d+)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

const inflight = new Map<string, Promise<Response>>();

export async function matchCachedResponse(
  cacheKey: Request | string,
): Promise<Response | undefined> {
  const cache = caches.default;
  const request =
    typeof cacheKey === "string" ? new Request(cacheKey, { method: "GET" }) : cacheKey;
  const hit = await cache.match(request);
  return hit ?? undefined;
}

export async function cachedFetch(
  request: Request,
  fetcher: () => Promise<Response>,
  ttlSeconds = DEFAULT_TTL_SECONDS,
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });
  const key = request.url;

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

  const work = (async (): Promise<Response> => {
    const response = await fetcher();
    const body = await response.clone().arrayBuffer();

    const headers = new Headers(response.headers);
    const effectiveTtl =
      maxAgeFromCacheControl(response.headers.get("Cache-Control")) ??
      ttlSeconds;
    headers.set("Cache-Control", `public, max-age=${effectiveTtl}`);
    headers.set("X-Cache", "MISS");

    const toCache = new Response(body, {
      status: response.status,
      headers,
    });

    const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void })
      .waitUntil;
    const put = cache.put(cacheKey, toCache.clone());
    if (ctx) ctx(put);
    else await put;

    return toCache;
  })();

  inflight.set(key, work);
  try {
    return await work;
  } finally {
    inflight.delete(key);
  }
}