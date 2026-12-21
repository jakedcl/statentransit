export type MemoryCachedResponse = {
  status: number;
  headers: Headers;
  body: ArrayBuffer;
  freshUntilMs: number;
  staleUntilMs: number;
};

let isolateEntry: MemoryCachedResponse | null = null;

export function readNetworkVehiclesMemory(nowMs = Date.now()): {
  fresh: MemoryCachedResponse | null;
  stale: MemoryCachedResponse | null;
} {
  if (!isolateEntry) return { fresh: null, stale: null };
  if (nowMs < isolateEntry.freshUntilMs) {
    return { fresh: isolateEntry, stale: null };
  }
  if (nowMs < isolateEntry.staleUntilMs) {
    return { fresh: null, stale: isolateEntry };
  }
  return { fresh: null, stale: null };
}

export function writeNetworkVehiclesMemory(
  response: Response,
  body: ArrayBuffer,
  freshTtlSeconds: number,
  staleTtlSeconds: number,
  nowMs = Date.now(),
): void {
  const headers = new Headers(response.headers);
  isolateEntry = {
    status: response.status,
    headers,
    body: body.slice(0),
    freshUntilMs: nowMs + freshTtlSeconds * 1000,
    staleUntilMs: nowMs + staleTtlSeconds * 1000,
  };
}

export function responseFromMemory(
  entry: MemoryCachedResponse,
  xCache: "HIT-MEM" | "STALE-MEM",
): Response {
  const headers = new Headers(entry.headers);
  headers.set("X-Cache", xCache);
  return new Response(entry.body.slice(0), { status: entry.status, headers });
}