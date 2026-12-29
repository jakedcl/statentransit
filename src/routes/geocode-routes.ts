import type { Context } from "hono";
import { isInSimServiceArea } from "../../config/sim-service-area";
import { isInRouteScope, sortSimRouteShortNames } from "../../config/scope";
import { autocompleteStops } from "../../config/stop-autocomplete";
import {
  fetchGeosearch,
  geocodeCacheKey,
  type GeocodeFeature,
} from "../mta/geosearch";
import { searchPlaces, searchPlacesLoosely } from "../mta/places";
import { cachedFetch, matchCachedResponse } from "../mta/cache";
import { isAllowedBrowserRequest } from "../security/origin";
import { rateLimitByIp, retryAfterSeconds } from "../security/rate-limit";
import { gtfsSchedule } from "../gtfs/schedule-data";
import type { AppEnv } from "./api";

type GeoCtx = Context<AppEnv>;
const MAX_GEOCODE_QUERY_LENGTH = 120;

function parseGeocodeFocus(c: GeoCtx): { lat: number; lon: number } | undefined {
  const latRaw = c.req.query("focusLat");
  const lonRaw = c.req.query("focusLon");
  if (latRaw === undefined && lonRaw === undefined) return undefined;
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  if (!isInSimServiceArea(lat, lon)) return undefined;
  return { lat, lon };
}

const ADDRESS_SEARCH_TIMEOUT_MS = 5_000;

/** Named places from our own list, plus street addresses from the city's search when it is up. */
async function resolveGeocodeResults(
  env: AppEnv["Bindings"],
  query: string,
  focus?: { lat: number; lon: number },
): Promise<{ results: GeocodeFeature[]; complete: boolean }> {
  const places = searchPlaces(query, focus);
  try {
    const signal = AbortSignal.timeout(ADDRESS_SEARCH_TIMEOUT_MS);
    const addresses = await fetchGeosearch(query, focus, signal, env);
    const results = [...places, ...addresses];
    return {
      results: results.length ? results : searchPlacesLoosely(query, focus),
      complete: true,
    };
  } catch (err) {
    if (!places.length) throw err;
    return { results: places, complete: false };
  }
}

async function geocodeSearchHandler(c: GeoCtx) {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json(
      {
        error: "forbidden",
        message: "This geocode request was blocked (origin not allowed).",
        results: [],
      },
      403,
    );
  }
  const rawQ = c.req.query("q")?.trim() ?? "";
  const q = rawQ.toLowerCase().replace(/\s+/g, " ");
  if (q.length < 2) {
    return c.json({ error: "q required (min 2 characters)" }, 400);
  }
  if (q.length > MAX_GEOCODE_QUERY_LENGTH) {
    return c.json({ error: `q must be ${MAX_GEOCODE_QUERY_LENGTH} characters or fewer`, results: [] }, 400);
  }

  const focus = parseGeocodeFocus(c);
  let geocodeCached = false;
  try {
    if (typeof caches !== "undefined") {
      geocodeCached = Boolean(
        await matchCachedResponse(geocodeCacheKey(q, focus)),
      );
    }
  } catch {
    geocodeCached = false;
  }
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 80,
    windowSeconds: 60,
    namespace: "geocode",
    cost: geocodeCached ? 0 : 1,
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json(
      {
        error: "rate_limited",
        retryAfter,
        message: "Too many lookups. Wait a moment, or pick a GTFS stop name.",
        results: [],
      },
      429,
      { "Retry-After": String(retryAfter) },
    );
  }
  const cacheRequest = new Request(geocodeCacheKey(q, focus));
  try {
    const response = await cachedFetch(
      cacheRequest,
      async () => {
        const { results, complete } = await resolveGeocodeResults(c.env, q, focus);
        return new Response(JSON.stringify({ results }), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            // Half an answer is worth showing, not worth keeping for an hour.
            "Cache-Control": complete ? "public, max-age=3600" : "no-store",
          },
        });
      },
      3600,
    );
    const payload = (await response.json()) as { results: unknown[] };
    return c.json({ results: payload.results ?? [] });
  } catch {
    return c.json(
      {
        error: "geocoder_unavailable",
        message:
          "Address lookup failed. Try a stop name from suggestions or use my location.",
        results: [],
      },
      502,
    );
  }
}

function routesServingStop(stopId: string): string[] {
  const found = new Set<string>();
  const byRoute = gtfsSchedule.routeDirectionStops ?? {};
  for (const [shortName, dirs] of Object.entries(byRoute)) {
    for (const ids of Object.values(dirs)) {
      if (ids.includes(stopId)) found.add(shortName);
    }
  }
  return sortSimRouteShortNames([...found].filter(isInRouteScope));
}

function geocodeStopsHandler(c: GeoCtx) {
  const q = c.req.query("q") ?? "";
  if (q.length > MAX_GEOCODE_QUERY_LENGTH) {
    return c.json({ error: `q must be ${MAX_GEOCODE_QUERY_LENGTH} characters or fewer`, results: [] }, 400);
  }
  c.header("Cache-Control", "public, max-age=86400");
  const results = autocompleteStops(gtfsSchedule.stops ?? {}, q)
    .map((row) => ({
      ...row,
      routes: routesServingStop(row.stopId),
    }))
    .filter((row) => row.routes.length > 0);
  return c.json({ results });
}

export { geocodeSearchHandler, geocodeStopsHandler };