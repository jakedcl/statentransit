/** When set (local load tests only), HTTP upstreams are rewritten to this origin. */
export type UpstreamMockEnv = {
  UPSTREAM_MOCK_ORIGIN?: string;
};

export function upstreamMockOrigin(env: UpstreamMockEnv): string | undefined {
  const raw = env.UPSTREAM_MOCK_ORIGIN?.trim();
  return raw || undefined;
}

/** Replaces scheme/host with the mock origin; path and query are preserved. */
export function rewriteUpstreamUrl(url: URL, mockOrigin: string): URL {
  const base = new URL(mockOrigin);
  return new URL(`${url.pathname}${url.search}`, base);
}

export function maybeRewriteUpstreamUrl(
  url: URL,
  env: UpstreamMockEnv,
): URL {
  const mock = upstreamMockOrigin(env);
  if (!mock) return url;
  return rewriteUpstreamUrl(url, mock);
}