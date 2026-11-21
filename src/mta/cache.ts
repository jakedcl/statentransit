const DEFAULT_TTL_SECONDS = 25;

export async function cachedFetch(
  request: Request,
  fetcher: () => Promise<Response>,
  ttlSeconds = DEFAULT_TTL_SECONDS,
): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(request.url, { method: "GET" });

  const cached = await cache.match(cacheKey);
  if (cached) {
    const headers = new Headers(cached.headers);
    headers.set("X-Cache", "HIT");
    return new Response(cached.body, { status: cached.status, headers });
  }

  const response = await fetcher();
  const body = await response.clone().arrayBuffer();

  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `public, max-age=${ttlSeconds}`);
  headers.set("X-Cache", "MISS");

  const toCache = new Response(body, {
    status: response.status,
    headers,
  });

  const ctx = (globalThis as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
  const put = cache.put(cacheKey, toCache.clone());
  if (ctx) ctx(put);
  else await put;

  return toCache;
}