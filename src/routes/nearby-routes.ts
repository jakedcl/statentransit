import type { Context } from "hono";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import {
  isOnStatenIsland,
  nearMeLocationHint,
} from "../../config/borough";
import { GTFS_DIRECTION_ID } from "../../config/favorites";
import { resolvePlaceLabel } from "../gtfs/place-label";
import {
  findNearestStopsForRoutes,
  formatDistanceImperial,
} from "../gtfs/near-stops";
import {
  fetchNominatimPlaceLabel,
  placeLabelCacheKey,
} from "../mta/reverse-geocode";
import geoStatic from "../data/gtfs-geo-static.json";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { computeAllRouteStatuses } from "../gtfs/route-status";
import { isInRouteScope } from "../../config/scope";
import {
  findNearbyOrNearestSimStops,
  findNearbySimStops,
} from "../../config/nearby-sim-stops";
import { parseArrivalsNearMilesParam } from "../../config/arrivals";
import { gateRoutesNearbyTraffic } from "../security/upstream-gate";
import {
  parseLatParam,
  parseLonParam,
  type ParsedCoord,
} from "../security/query-params";
import { parseCommuteDirection } from "./route-helpers";
import type { AppEnv } from "./api";

type NearbyCtx = Context<AppEnv>;

async function cachedPlaceLabel(
  env: AppEnv["Bindings"],
  lat: number,
  lon: number,
): Promise<{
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
        () => fetchNominatimPlaceLabel(lat, lon, undefined, env),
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

export function stopsNearbyHandler(c: NearbyCtx) {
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
    const { commute, stops } = findNearbySimStops(geoStatic, lat, lon, null);
    return c.json({
      asOf: now.toISOString(),
      commute,
      stops,
      beyondRange: false,
    });
  }
  const { commute, stops, beyondRange } = findNearbyOrNearestSimStops(
    geoStatic,
    lat,
    lon,
  );
  return c.json({
    asOf: now.toISOString(),
    commute,
    stops,
    beyondRange,
  });
}

export async function routesNearbyHandler(c: NearbyCtx) {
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
  const placeKey = placeLabelCacheKey(lat, lon);
  const placeCached = await matchCachedResponse(
    new Request(placeKey),
  );
  if (!placeCached) {
    const blocked = await gateRoutesNearbyTraffic(c);
    if (blocked) return blocked;
  }
  const place = await cachedPlaceLabel(c.env, lat, lon);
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
}
