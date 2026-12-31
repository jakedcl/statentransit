import type { Context } from "hono";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import { DEFAULT_ROUTE_SHORTCUTS } from "../../config/favorites";
import {
  filterAlertsForRoutes,
  parseGtfsBusAlerts,
} from "../mta/gtfs-alerts";
import type { ServiceAlert } from "../mta/types";
import { maybeRewriteUpstreamUrl } from "../upstream/mock-origin";
import { busAlertsCacheKey } from "../upstream/cache-keys";
import { gateAgencyLiveTraffic, gateMtaLiveTraffic } from "../security/upstream-gate";
import { loadNycFerryRt, nycferryRtCacheMiss } from "../ferry/nyc-ferry-rt";
import type { AppEnv } from "./api";

type AlertsCtx = Context<AppEnv>;

const BUS_ALERTS_JSON =
  "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fbus-alerts.json";
const BUS_ALERTS_CACHE_KEY = busAlertsCacheKey();

function tagBusAlerts(alerts: ServiceAlert[]): ServiceAlert[] {
  return alerts.map((alert) => ({ ...alert, agencyId: "mta-nyct-sim" }));
}

function nycferryAlertsFromSnapshot(
  snapshot: Awaited<ReturnType<typeof loadNycFerryRt>>,
): ServiceAlert[] {
  if (!snapshot) return [];
  const nowUnix = Math.floor(Date.now() / 1000);
  const out: ServiceAlert[] = [];
  for (const alert of snapshot.alerts) {
    if (alert.activeStart && nowUnix < alert.activeStart) continue;
    if (alert.activeEnd && nowUnix > alert.activeEnd) continue;
    if (!alert.header) continue;
    out.push({
      situationId: `nycf:${alert.id}`.slice(0, 120),
      summary: alert.header,
      description: alert.description || alert.header,
      creationTime: null,
      publicationStart: alert.activeStart
        ? new Date(alert.activeStart * 1000).toISOString()
        : null,
      publicationEnd: alert.activeEnd
        ? new Date(alert.activeEnd * 1000).toISOString()
        : null,
      affectedLineRefs: alert.routeIds,
      agencyId: "nyc-ferry",
    });
  }
  return out;
}

function waitUntilFrom(c: AlertsCtx): ((work: Promise<unknown>) => void) | undefined {
  try {
    return (work) => c.executionCtx.waitUntil(work);
  } catch {
    return undefined;
  }
}

async function loadFerryAlerts(
  c: AlertsCtx,
): Promise<{ alerts: ServiceAlert[]; failed: boolean }> {
  try {
    const miss = await nycferryRtCacheMiss("alert");
    if (miss) {
      const blocked = await gateAgencyLiveTraffic(c, "nyc-ferry", 1);
      if (blocked) return { alerts: [], failed: false };
    }
    const snapshot = await loadNycFerryRt("alert", c.env, waitUntilFrom(c));
    if (!snapshot) return { alerts: [], failed: true };
    return { alerts: nycferryAlertsFromSnapshot(snapshot), failed: false };
  } catch {
    return { alerts: [], failed: true };
  }
}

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

  const ferryAlertsPromise = loadFerryAlerts(c);

  const cacheRequest = new Request(BUS_ALERTS_CACHE_KEY);
  let busAlerts: ServiceAlert[] = [];
  let fetchedAt: string | null = null;
  let busFailed = false;
  try {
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
        const alerts = tagBusAlerts(parseGtfsBusAlerts(data));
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

    if (cached.ok) {
      const payload = (await cached.json()) as {
        fetchedAt: string;
        alerts: ServiceAlert[];
      };
      fetchedAt = payload.fetchedAt;
      busAlerts = filterAlertsForRoutes(payload.alerts, routeList);
    } else {
      busFailed = true;
    }
  } catch {
    busAlerts = [];
    busFailed = true;
  }

  const ferry = await ferryAlertsPromise;
  const failed = [
    ...(busFailed ? ["mta-nyct-sim"] : []),
    ...(ferry.failed ? ["nyc-ferry"] : []),
  ];
  return c.json({
    fetchedAt,
    alerts: [...busAlerts, ...ferry.alerts],
    failed,
  });
}
