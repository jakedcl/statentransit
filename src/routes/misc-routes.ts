import type { Context } from "hono";
import { usingFixtureMode } from "../mta/load-fixture";
import { gtfsSchedule } from "../gtfs/schedule-data";
import type { AppEnv } from "./api";

type MiscCtx = Context<AppEnv>;

export function healthHandler(c: MiscCtx) {
  return c.json({
    ok: true,
    fixtureMode: usingFixtureMode(c.env),
    timezone: "America/New_York",
  });
}

export function gtfsGeoHandler(c: MiscCtx) {
  c.header("Cache-Control", "public, max-age=86400");
  return c.json({
    stops: gtfsSchedule.stops ?? {},
    routeDirectionStops: gtfsSchedule.routeDirectionStops ?? {},
    routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns ?? {},
  });
}
