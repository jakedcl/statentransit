import type { Context } from "hono";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import { DEFAULT_ROUTE_SHORTCUTS } from "../../config/favorites";
import {
  filterAlertsForRoutes,
  parseGtfsBusAlerts,
} from "../mta/gtfs-alerts";
import { maybeRewriteUpstreamUrl } from "../upstream/mock-origin";
import { busAlertsCacheKey } from "../upstream/cache-keys";
import { gateMtaLiveTraffic } from "../security/upstream-gate";
import type { AppEnv } from "./api";

type AlertsCtx = Context<AppEnv>;

const BUS_ALERTS_JSON =
  "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fbus-alerts.json";
const BUS_ALERTS_CACHE_KEY = busAlertsCacheKey();

export async function alertsHandler(c: AlertsCtx) {
  const needsUpstream = !(await matchCachedResponse(BUS_ALERTS_CACHE_KEY));
  const blocked = await gateMtaLiveTraffic(c, needsUpstream ? 1 : 0);
  if (blocked) return blocked;

  const routeList =
    c.req
      .query("routes")
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean) ?? [...DEFAULT_ROUTE_SHORTCUTS];

  const cacheRequest = new Request(BUS_ALERTS_CACHE_KEY);
  const cached = await cachedFetch(
    cacheRequest,
    async () => {
      const alertsUrl = maybeRewriteUpstreamUrl(
        new URL(BUS_ALERTS_JSON),
        c.env,
      );
      const res = await fetch(alertsUrl.toString());
      if (!res.ok) {
        return new Response(JSON.stringify({ alerts: [], fetchedAt: null }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        });
      }
      const data: unknown = await res.json();
      const alerts = parseGtfsBusAlerts(data);
      return new Response(
        JSON.stringify({ fetchedAt: new Date().toISOString(), alerts }),
        {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=60",
          },
        },
      );
    },
    60,
  );

  if (!cached.ok) {
    return c.json({ fetchedAt: new Date().toISOString(), alerts: [] });
  }

  const payload = (await cached.json()) as {
    fetchedAt: string;
    alerts: import("../mta/types").ServiceAlert[];
  };
  const alerts = filterAlertsForRoutes(payload.alerts, routeList);
  return c.json({
    fetchedAt: payload.fetchedAt,
    alerts,
  });
}
