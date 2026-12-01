import type { Context } from "hono";
import { NETWORK_VEHICLES_CACHE_TTL_SECONDS } from "../../config/network-map";
import { networkMapData } from "../gtfs/network-map-data";
import { fetchNetworkVehicles } from "../mta/network-vehicles";
import { isAllowedBrowserRequest } from "../security/origin";
import { rateLimitByIp } from "../security/rate-limit";
import type { AppEnv } from "./api";

type NetCtx = Context<AppEnv>;

async function gateNetworkApi(c: NetCtx):
  Promise<Response | null> {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json(
      {
        error: "forbidden",
        message: "This request was blocked (origin not allowed).",
      },
      403,
    );
  }
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 30,
    windowSeconds: 60,
    namespace: "network-map",
  });
  if (!limited.ok) {
    return c.json(
      {
        error: "rate_limited",
        retryAfter: limited.retryAfter,
        message: "Too many map requests. Wait a moment and retry.",
      },
      429,
    );
  }
  return null;
}

export async function networkMapHandler(c: NetCtx) {
  const blocked = await gateNetworkApi(c);
  if (blocked) return blocked;
  return c.json(networkMapData, 200, {
    "Cache-Control": "public, max-age=3600",
  });
}

export async function networkVehiclesHandler(c: NetCtx) {
  const blocked = await gateNetworkApi(c);
  if (blocked) return blocked;
  try {
    const response = await fetchNetworkVehicles(
      c.env,
      NETWORK_VEHICLES_CACHE_TTL_SECONDS,
    );
    const headers = new Headers(response.headers);
    const hit = response.headers.get("X-Cache");
    if (hit) headers.set("X-Cache", hit);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return c.json(
      {
        asOf: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        source: "live",
        routes: [],
        vehicles: [],
        upstreamCalls: 0,
        fetchMode: "operator",
        feedStatus: "operator_failed",
        error: "feed_unavailable",
        message: "Live bus positions are temporarily unavailable.",
      },
      200,
    );
  }
}