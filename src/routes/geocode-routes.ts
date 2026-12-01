import { Hono } from "hono";
import { autocompleteStops } from "../../config/stop-autocomplete";
import {
  fetchGeosearch,
  geocodeCacheKey,
} from "../mta/geosearch";
import { cachedFetch } from "../mta/cache";
import { isAllowedBrowserRequest } from "../security/origin";
import { rateLimitByIp } from "../security/rate-limit";
import { gtfsSchedule } from "../gtfs/schedule-data";
import type { AppEnv } from "./api";

const geocode = new Hono<AppEnv>();

geocode.get("/", async (c) => {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json({ error: "forbidden" }, 403);
  }
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 40,
    windowSeconds: 60,
    namespace: "geocode",
  });
  if (!limited.ok) {
    return c.json({ error: "rate_limited", retryAfter: limited.retryAfter }, 429);
  }

  const q = c.req.query("q")?.trim() ?? "";
  if (q.length < 2) {
    return c.json({ error: "q required (min 2 characters)" }, 400);
  }

  const cacheRequest = new Request(geocodeCacheKey(q));
  try {
    const response = await cachedFetch(
      cacheRequest,
      async () => {
        const results = await fetchGeosearch(q);
        return new Response(JSON.stringify({ results }), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
      3600,
    );
    return response;
  } catch {
    return c.json(
      {
        error: "geocoder_unavailable",
        message:
          "NYC Geosearch is down right now. Try a GTFS stop name from the suggestions, or use my location.",
        results: [],
      },
      502,
    );
  }
});

geocode.get("/stops", (c) => {
  c.header("Cache-Control", "public, max-age=86400");
  const q = c.req.query("q") ?? "";
  const results = autocompleteStops(gtfsSchedule.stops ?? {}, q);
  return c.json({ results });
});

export { geocode };