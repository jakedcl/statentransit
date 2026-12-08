import { Hono } from "hono";
import { cachedFetch } from "../mta/cache";
import {
  buildAgencyRoutesUrl,
  buildStopInfoUrl,
  buildStopMonitoringUrl,
  buildVehicleMonitoringUrl,
  fetchMtaJson,
  normalizeLineRef,
} from "../mta/client";
import { loadFixture, usingFixtureMode } from "../mta/load-fixture";
import {
  parseAgencyRoutes,
  parseStopMonitoringResponse,
  parseVehicleMonitoringResponse,
} from "../mta/parse-siri";
import { parseStopInfoResponse } from "../mta/route-shape";
import {
  isOnStatenIsland,
  nearMeLocationHint,
} from "../../config/borough";
import {
  DEFAULT_ROUTE_SHORTCUTS,
  GTFS_DIRECTION_ID,
  type CommuteDirection,
} from "../../config/favorites";
import {
  filterAlertsForRoutes,
  parseGtfsBusAlerts,
} from "../mta/gtfs-alerts";
import { resolvePlaceLabel } from "../gtfs/place-label";
import {
  findNearestStopsForRoutes,
  formatDistanceImperial,
} from "../gtfs/near-stops";
import {
  fetchNominatimPlaceLabel,
  placeLabelCacheKey,
} from "../mta/reverse-geocode";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { filterArrivalsToScope, isInRouteScope } from "../../config/scope";
import {
  findNearbyOrNearestSimStops,
  findNearbySimStops,
} from "../../config/nearby-sim-stops";
import {
  parseArrivalsNearMilesParam,
  STOP_MONITORING_BATCH_SIZE,
} from "../../config/arrivals";
import type { AgencyRoute, StopMonitoringPayload, VehicleMonitoringPayload } from "../mta/types";
import {
  geocodeSearchHandler,
  geocodeStopsHandler,
} from "./geocode-routes";
import {
  networkMapHandler,
  networkMapLinesHandler,
  networkVehiclesHandler,
  routeLayoutHandler,
} from "./network-routes";
import { trip } from "./trip-plan-routes";
import {
  agencyRoutesCacheKey,
  stopInfoCacheKey,
  stopMonitoringCacheKey,
  vehicleMonitoringCacheKey,
} from "../mta/api-cache-keys";
import {
  gateMtaLiveTraffic,
  gateRoutesNearbyTraffic,
} from "../security/upstream-gate";
import {
  parseLatParam,
  parseLonParam,
  parseOptionalAtParam,
  type ParsedCoord,
} from "../security/query-params";

export type AppEnv = {
  Bindings: {
    MTA_BUSTIME_API_KEY?: string;
    ASSETS: Fetcher;
  };
};

const api = new Hono<AppEnv>();

api.get("/health", (c) =>
  c.json({
    ok: true,
    fixtureMode: usingFixtureMode(c.env),
    timezone: "America/New_York",
  }),
);

function parseCommuteDirection(raw: string | undefined): CommuteDirection | undefined {
  if (raw === "to_city" || raw === "from_city") return raw;
  return undefined;
}

api.get("/routes/status", (c) => {
  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }
  const now = atParsed.date;
  const commute = parseCommuteDirection(c.req.query("direction"));
  const routes = computeAllRouteStatuses(now, commute);
  return c.json({
    timezone: "America/New_York",
    asOf: now.toISOString(),
    scheduleBuiltAt: gtfsSchedule.builtAt,
    direction: commute ?? "all",
    routes,
  });
});

const BUS_ALERTS_JSON =
  "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fbus-alerts.json";
const BUS_ALERTS_CACHE_KEY = "https://statentransit.internal/cache/bus-gtfs-alerts";

api.get("/alerts", async (c) => {
  const blocked = await gateMtaLiveTraffic(c);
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
      const res = await fetch(BUS_ALERTS_JSON);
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
});

api.get("/gtfs/geo", (c) => {
  c.header("Cache-Control", "public, max-age=86400");
  return c.json({
    stops: gtfsSchedule.stops ?? {},
    routeDirectionStops: gtfsSchedule.routeDirectionStops ?? {},
    routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns ?? {},
  });
});

api.get("/geocode", geocodeSearchHandler);
api.get("/geocode/stops", geocodeStopsHandler);
api.route("/trip", trip);

api.get("/network/map", networkMapHandler);
api.get("/network/lines", networkMapLinesHandler);
api.get("/routes/:routeRef/layout", routeLayoutHandler);
api.get("/vehicles", networkVehiclesHandler);

async function cachedPlaceLabel(lat: number, lon: number): Promise<{
  label: string;
  source: "gtfs" | "nominatim";
}> {
  const cacheRequest = new Request(placeLabelCacheKey(lat, lon));
  const response = await cachedFetch(
    cacheRequest,
    async () => {
      const resolved = await resolvePlaceLabel(
        gtfsSchedule,
        lat,
        lon,
        () => fetchNominatimPlaceLabel(lat, lon),
      );
      return new Response(JSON.stringify(resolved), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      });
    },
    300,
  );
  return (await response.json()) as {
    label: string;
    source: "gtfs" | "nominatim";
  };
}

api.get("/stops/nearby", (c) => {
  const latParsed = parseLatParam(c.req.query("lat"));
  const lonParsed = parseLonParam(c.req.query("lon"));
  if (!latParsed.ok || !lonParsed.ok) {
    const failed = (!latParsed.ok ? latParsed : lonParsed) as Extract<
      ParsedCoord,
      { ok: false }
    >;
    return c.json(
      { error: "invalid_coords", message: failed.message },
      400,
    );
  }
  const lat = latParsed.value;
  const lon = lonParsed.value;
  const now = new Date();
  const nearMiles = parseArrivalsNearMilesParam(c.req.query("nearMiles"));
  if (nearMiles === null) {
    const { commute, stops } = findNearbySimStops(
      gtfsSchedule,
      lat,
      lon,
      null,
    );
    return c.json({
      asOf: now.toISOString(),
      commute,
      stops,
      beyondRange: false,
    });
  }
  const { commute, stops, beyondRange } = findNearbyOrNearestSimStops(
    gtfsSchedule,
    lat,
    lon,
  );
  return c.json({
    asOf: now.toISOString(),
    commute,
    stops,
    beyondRange,
  });
});

api.get("/routes/nearby", async (c) => {
  const blocked = await gateRoutesNearbyTraffic(c);
  if (blocked) return blocked;

  const latParsed = parseLatParam(c.req.query("lat"));
  const lonParsed = parseLonParam(c.req.query("lon"));
  if (!latParsed.ok || !lonParsed.ok) {
    const failed = (!latParsed.ok ? latParsed : lonParsed) as Extract<
      ParsedCoord,
      { ok: false }
    >;
    return c.json(
      { error: "invalid_coords", message: failed.message },
      400,
    );
  }
  const lat = latParsed.value;
  const lon = lonParsed.value;
  const commute =
    parseCommuteDirection(c.req.query("direction")) ?? "to_city";

  const now = new Date();
  const place = await cachedPlaceLabel(lat, lon);
  const hint = nearMeLocationHint(commute, lat, lon);
  if (hint) {
    return c.json({
      direction: commute,
      asOf: now.toISOString(),
      results: [],
      hint,
      userOnStatenIsland: isOnStatenIsland(lat, lon),
      placeLabel: place.label,
    });
  }

  const statuses = computeAllRouteStatuses(now, commute);
  const running = statuses
    .filter((r) => r.running && isInRouteScope(r.shortName))
    .map((r) => r.shortName);
  const directionId = GTFS_DIRECTION_ID[commute];
  const nearest = findNearestStopsForRoutes(
    gtfsSchedule,
    running,
    directionId,
    lat,
    lon,
    commute,
  ).map((row) => ({
    ...row,
    distanceLabel: formatDistanceImperial(row.distanceMeters),
  }));

  return c.json({
    direction: commute,
    asOf: now.toISOString(),
    results: nearest,
    userOnStatenIsland: isOnStatenIsland(lat, lon),
    placeLabel: place.label,
  });
});

function cachedStopMonitoring(
  env: AppEnv["Bindings"],
  stopId: string,
  useV2: boolean,
): Promise<Response> {
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopMonitoringUrl(monitoringRef, useV2);
  const fixtureKey = `${url.pathname}:${monitoringRef}`;

  // Same canonical key for the single-stop and batch routes.
  return cachedFetch(new Request(stopMonitoringCacheKey(stopId, useV2)), async () => {
    const { data, source, fetchedAt } = await fetchMtaJson(env, url, fixtureKey, loadFixture);
    const parsed = parseStopMonitoringResponse(data, stopId);
    const payload: StopMonitoringPayload = {
      stopCode: stopId,
      responseTimestamp: parsed.responseTimestamp,
      fetchedAt,
      cacheAgeSeconds: null,
      arrivals: filterArrivalsToScope(parsed.arrivals),
      alerts: parsed.alerts,
    };
    return jsonResponse(payload, { "X-Data-Source": source });
  });
}

api.get("/stops/monitoring", async (c) => {
  const raw = c.req.query("ids");
  const ids = raw?.split(",").map((id) => id.trim()) ?? [];
  if (
    ids.length === 0 ||
    ids.length > STOP_MONITORING_BATCH_SIZE ||
    ids.some((id) => !/^\d+$/.test(id))
  ) {
    return c.json({ error: "Provide 1 to 12 numeric stop IDs" }, 400);
  }
  const unique = [...new Set(ids)];

  // Each stop can cost an upstream MTA fetch, so charge the shared live-traffic quota per stop.
  const blocked = await gateMtaLiveTraffic(c, unique.length);
  if (blocked) return blocked;

  const entries = await Promise.all(unique.map(async (id) => {
    try {
      const response = await cachedStopMonitoring(c.env, id, true);
      return [id, response.ok ? (await response.json() as StopMonitoringPayload) : null] as const;
    } catch {
      return [id, null] as const;
    }
  }));
  return c.json(Object.fromEntries(entries), 200, { "Cache-Control": "no-store" });
});

api.get("/stops/:stopId/monitoring", async (c) => {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  return cachedStopMonitoring(c.env, stopId, c.req.query("cancellation") !== "0");
});

api.get("/stops/:stopId", async (c) => {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const stopId = c.req.param("stopId").replace(/\D/g, "");
  if (!stopId) {
    return c.json({ error: "stopId required" }, 400);
  }
  const monitoringRef = `MTA_${stopId}`;
  const url = buildStopInfoUrl(monitoringRef);
  const fixtureKey = url.pathname;

  const cacheRequest = new Request(stopInfoCacheKey(stopId));
  try {
    return await cachedFetch(cacheRequest, async () => {
      const { data, source, fetchedAt } = await fetchMtaJson(
        c.env,
        url,
        fixtureKey,
        loadFixture,
      );
      const payload = parseStopInfoResponse(data, fetchedAt);
      return jsonResponse(payload, { "X-Data-Source": source });
    });
  } catch (err) {
    // An unknown stop is "not found", not a server fault: MTA answers either a 4xx or a
    // 200 with a null body (which our parser reports as "Invalid stop response").
    if (
      err instanceof Error &&
      (/^MTA API 4\d\d/.test(err.message) || err.message === "Invalid stop response")
    ) {
      return c.json({ error: "stop_not_found" }, 404);
    }
    throw err;
  }
});

api.get("/routes/:routeRef/vehicles", async (c) => {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const routeRef = decodeURIComponent(c.req.param("routeRef"));
  const lineRef = normalizeLineRef(routeRef);
  const url = buildVehicleMonitoringUrl(lineRef);
  const fixtureKey = `${url.pathname}:${lineRef}`;

  const cacheRequest = new Request(vehicleMonitoringCacheKey(lineRef));
  return cachedFetch(cacheRequest, async () => {
    try {
      const { data, source, fetchedAt } = await fetchMtaJson(
        c.env,
        url,
        fixtureKey,
        loadFixture,
      );
      const parsed = parseVehicleMonitoringResponse(data);
      const payload: VehicleMonitoringPayload = {
        lineRef: parsed.lineRef || lineRef,
        responseTimestamp: parsed.responseTimestamp,
        fetchedAt,
        cacheAgeSeconds: null,
        vehicles: parsed.vehicles,
        alerts: parsed.alerts,
      };
      return jsonResponse(payload, { "X-Data-Source": source });
    } catch (err) {
      if (!usingFixtureMode(c.env)) throw err;
      const fetchedAt = new Date().toISOString();
      const payload: VehicleMonitoringPayload = {
        lineRef,
        responseTimestamp: fetchedAt,
        fetchedAt,
        cacheAgeSeconds: null,
        vehicles: [],
        alerts: [],
      };
      return jsonResponse(payload, { "X-Data-Source": "fixture-empty" });
    }
  });
});

api.get("/agencies/:agencyId/routes", async (c) => {
  const blocked = await gateMtaLiveTraffic(c);
  if (blocked) return blocked;

  const agencyId = decodeURIComponent(c.req.param("agencyId"));
  const url = buildAgencyRoutesUrl(agencyId);
  const queryRaw = c.req.query("q");
  const query = queryRaw?.toLowerCase().trim().replace(/\s+/g, " ");
  if (query && query.length > 80) {
    return c.json({ error: "q too long (max 80 characters)" }, 400);
  }

  const cacheRequest = new Request(agencyRoutesCacheKey(agencyId, query));
  return cachedFetch(cacheRequest, async () => {
    if (usingFixtureMode(c.env)) {
      const simRoutes: AgencyRoute[] = Object.keys(
        gtfsSchedule.routeDirectionStops ?? {},
      )
        .filter(isInRouteScope)
        .sort()
        .map((shortName) => ({
        id: `MTA NYCT_${shortName}`,
        shortName,
        longName: `${shortName} (fixture)`,
        color: "00933C",
        textColor: "FFFFFF",
        agencyId: "MTA NYCT",
      }));
      const filtered = query
        ? simRoutes.filter(
            (r) =>
              r.shortName.toLowerCase().includes(query) ||
              r.longName.toLowerCase().includes(query),
          )
        : simRoutes;
      return jsonResponse({ routes: filtered, fetchedAt: new Date().toISOString() });
    }

    const { data, source, fetchedAt } = await fetchMtaJson(
      c.env,
      url,
      url.pathname,
      loadFixture,
    );
    let routes = parseAgencyRoutes(data);
    if (query) {
      routes = routes.filter(
        (r) =>
          r.shortName.toLowerCase().includes(query) ||
          r.longName.toLowerCase().includes(query) ||
          r.id.toLowerCase().includes(query),
      );
    }
    return jsonResponse({ routes, fetchedAt }, { "X-Data-Source": source });
  });
});

function jsonResponse(
  body: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=25",
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  }
  return new Response(JSON.stringify(body), { headers });
}

export { api };