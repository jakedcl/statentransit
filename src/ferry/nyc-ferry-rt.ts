import { getAgency } from "../../config/agencies";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import { maybeRewriteUpstreamUrl } from "../upstream/mock-origin";
import {
  NYCFERRY_RT_STALE_SECONDS,
  NYCFERRY_RT_TTL_SECONDS,
  nycferryRtCacheKey,
} from "./cache-keys";
import { decodeGtfsRt, type GtfsRtFeed } from "./gtfs-rt-decode";

export type NycFerryRtKind = "tripupdate" | "vehicleposition" | "alert";

export type NycFerryRtSnapshot = {
  fetchedAt: string;
  feedTimestamp: number | null;
  tripUpdates: GtfsRtFeed["tripUpdates"];
  vehicles: GtfsRtFeed["vehicles"];
  alerts: GtfsRtFeed["alerts"];
};

type RtEnv = {
  UPSTREAM_MOCK_ORIGIN?: string;
};

function feedUrl(kind: NycFerryRtKind): string {
  const rt = getAgency("nyc-ferry").feedRt;
  if (kind === "tripupdate") return rt?.tripUpdates ?? "";
  if (kind === "vehicleposition") return rt?.vehiclePositions ?? "";
  return rt?.alerts ?? "";
}

function snapshotFromFeed(feed: GtfsRtFeed): NycFerryRtSnapshot {
  return {
    fetchedAt: new Date().toISOString(),
    feedTimestamp: feed.timestamp,
    tripUpdates: feed.tripUpdates,
    vehicles: feed.vehicles,
    alerts: feed.alerts,
  };
}

async function fetchAndDecode(
  kind: NycFerryRtKind,
  env: RtEnv,
): Promise<NycFerryRtSnapshot> {
  const url = feedUrl(kind);
  if (!url) throw new Error(`NYC Ferry ${kind} URL missing`);
  const rewritten = maybeRewriteUpstreamUrl(new URL(url), env);
  const res = await fetch(rewritten.toString(), {
    headers: { Accept: "application/x-protobuf" },
  });
  if (!res.ok) {
    throw new Error(`NYC Ferry ${kind} HTTP ${res.status}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength < 2) throw new Error(`NYC Ferry ${kind} empty`);
  return snapshotFromFeed(decodeGtfsRt(bytes));
}

/**
 * Decoded NYC Ferry GTFS-RT JSON from the edge cache.
 * Cache miss fetches protobuf once per colo per TTL; hits skip decode.
 * On upstream failure, a stale decoded copy is served when one exists.
 */
export async function loadNycFerryRt(
  kind: NycFerryRtKind,
  env: RtEnv,
  waitUntil?: (work: Promise<unknown>) => void,
): Promise<NycFerryRtSnapshot | null> {
  const cacheKey = nycferryRtCacheKey(kind);
  try {
    const cached = await cachedFetch(
      new Request(cacheKey),
      async () => {
        const snapshot = await fetchAndDecode(kind, env);
        return new Response(JSON.stringify(snapshot), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${NYCFERRY_RT_TTL_SECONDS}`,
          },
        });
      },
      NYCFERRY_RT_TTL_SECONDS,
      {
        staleWhileRevalidateSeconds: NYCFERRY_RT_STALE_SECONDS,
        waitUntil,
      },
    );
    if (cached.ok) {
      return (await cached.json()) as NycFerryRtSnapshot;
    }
  } catch {
    // Fall through to stale JSON.
  }

  const stale = await matchCachedResponse(cacheKey, { allowStale: true });
  if (!stale) return null;
  try {
    return (await stale.json()) as NycFerryRtSnapshot;
  } catch {
    return null;
  }
}

export async function nycferryRtCacheMiss(kind: NycFerryRtKind): Promise<boolean> {
  return !(await matchCachedResponse(nycferryRtCacheKey(kind)));
}
