import type { Context } from "hono";
import { getDefaultAgency } from "../../config/agencies";
import { NETWORK_VEHICLES_CACHE_TTL_SECONDS } from "../../config/network-map";
import { networkDirectionLabel } from "../../config/network-direction";
import { isInRouteScope } from "../../config/scope";
import { networkMapData, networkMapPublicData } from "../gtfs/network-map-data";
import { networkMapLinesData } from "../gtfs/network-map-lines-data";
import {
  formatRouteOperatingHoursCaption,
  routeOperatingHoursSegments,
  segmentsToCaption,
} from "../gtfs/operating-hours-caption";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { BROWSER_CACHE_LIVE, matchCachedResponse } from "../mta/cache";
import {
  fetchNetworkVehicles,
  NETWORK_VEHICLES_BUNDLE_CACHE_URL,
  readStaleNetworkVehiclesResponse,
} from "../mta/network-vehicles";
import { isAllowedAppHost, isAllowedBrowserRequest } from "../security/origin";
import { rateLimitByIp, retryAfterSeconds } from "../security/rate-limit";
import type { AppEnv } from "./api";

type NetCtx = Context<AppEnv>;

function gateNetworkOrigin(c: NetCtx): Response | null {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json(
      {
        error: "forbidden",
        message: "This request was blocked (origin not allowed).",
      },
      403,
    );
  }
  return null;
}

async function gateNetworkApi(
  c: NetCtx,
  opts?: { chargeRateLimit?: boolean },
): Promise<Response | null> {
  const originBlock = gateNetworkOrigin(c);
  if (originBlock) return originBlock;
  if (opts?.chargeRateLimit === false) return null;
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 120,
    windowSeconds: 60,
    namespace: `${getDefaultAgency().id}-network-map`,
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json(
      {
        error: "rate_limited",
        retryAfter,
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
  return c.json(networkMapPublicData, 200, {
    "Cache-Control": "public, max-age=0, must-revalidate",
    ETag: `"${networkMapLinesData.etag}"`,
  });
}

export async function networkMapLinesHandler(c: NetCtx) {
  const blocked = await gateNetworkApi(c);
  if (blocked) return blocked;
  const etag = `"${networkMapLinesData.etag}"`;
  if (c.req.header("If-None-Match") === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=0, must-revalidate",
      },
    });
  }
  return c.json(networkMapLinesData, 200, {
    ETag: etag,
    "Cache-Control": "public, max-age=0, must-revalidate",
  });
}

export async function routeLayoutHandler(c: NetCtx) {
  const blocked = await gateNetworkApi(c);
  if (blocked) return blocked;

  const routeRef = decodeURIComponent(c.req.param("routeRef") ?? "").trim();
  if (!routeRef || !isInRouteScope(routeRef)) {
    return c.json({ error: "not_found" }, 404);
  }
  const route = networkMapData.routes[routeRef];
  if (!route) {
    return c.json({ error: "not_found" }, 404);
  }

  const directions = route.directions.map((dir) => ({
    directionId: dir.directionId,
    directionLabel: networkDirectionLabel(dir.directionId),
    stops: dir.stopIds
      .map((stopId) => {
        const row = networkMapData.stops[stopId];
        if (!row) return null;
        const dropOffOnly = row.length >= 4 && row[3] === 1;
        return {
          stopId,
          name: row[0],
          lat: row[1],
          lon: row[2],
          dropOffOnly,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null),
  }));

  const operatingHoursSegments = routeOperatingHoursSegments(
    gtfsSchedule,
    routeRef,
  );
  const operatingHoursCaption = operatingHoursSegments
    ? segmentsToCaption(operatingHoursSegments)
    : formatRouteOperatingHoursCaption(gtfsSchedule, routeRef);

  return c.json({
    route: routeRef,
    directions,
    operatingHoursCaption,
    operatingHoursSegments,
  });
}

function allowedDebugOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return isAllowedAppHost(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function networkVehiclesDebugEnabled(request: Request): boolean {
  const url = new URL(request.url);
  if (url.searchParams.get("debug") !== "1") return false;
  return allowedDebugOrigin(request);
}

export async function networkVehiclesHandler(c: NetCtx) {
  const originBlock = gateNetworkOrigin(c);
  if (originBlock) return originBlock;
  const bundleCached = await matchCachedResponse(NETWORK_VEHICLES_BUNDLE_CACHE_URL, {
    allowStale: true,
  });
  const blocked = await gateNetworkApi(c, {
    chargeRateLimit: !bundleCached,
  });
  if (blocked) return blocked;
  try {
    const response = await fetchNetworkVehicles(
      c.env,
      NETWORK_VEHICLES_CACHE_TTL_SECONDS,
      {
        debug: networkVehiclesDebugEnabled(c.req.raw),
        waitUntil: (work) => c.executionCtx.waitUntil(work),
      },
    );
    const headers = new Headers(response.headers);
    const hit = response.headers.get("X-Cache");
    if (hit) headers.set("X-Cache", hit);
    headers.set("Cache-Control", BROWSER_CACHE_LIVE);
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error("network vehicles failed", detail);
    const stale = await readStaleNetworkVehiclesResponse(
      NETWORK_VEHICLES_CACHE_TTL_SECONDS,
    );
    if (stale) {
      const headers = new Headers(stale.headers);
      headers.set("X-Feed-Degraded", "stale-fallback");
      headers.set("Cache-Control", BROWSER_CACHE_LIVE);
      return new Response(stale.body, { status: stale.status, headers });
    }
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
        ...(allowedDebugOrigin(c.req.raw) ? { detail: detail.slice(0, 300) } : {}),
        message: "Live bus positions are temporarily unavailable.",
      },
      200,
    );
  }
}