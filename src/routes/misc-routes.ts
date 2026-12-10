import type { Context } from "hono";
import { usingFixtureMode } from "../mta/load-fixture";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { scheduleCoverageForApi } from "../gtfs/schedule-coverage";
import type { AppEnv } from "./api";

type MiscCtx = Context<AppEnv>;

export function healthHandler(c: MiscCtx) {
  const now = new Date();
  const schedule = scheduleCoverageForApi(gtfsSchedule, now);
  return c.json({
    ok: true,
    fixtureMode: usingFixtureMode(c.env),
    timezone: "America/New_York",
    scheduleBuiltAt: schedule.builtAt,
    scheduleCoverageStart: schedule.coverageStartYmd,
    scheduleCoverageEnd: schedule.coverageEndYmd,
    scheduleReliable: schedule.scheduleReliable,
  });
}

export function gtfsGeoHandler(c: MiscCtx) {
  c.header("Cache-Control", "public, max-age=86400");
  return c.json({
    stops: gtfsSchedule.stops ?? {},
    routeDirectionStops: gtfsSchedule.routeDirectionStops ?? {},
    routeDirectionBoardStops: gtfsSchedule.routeDirectionBoardStops ?? {},
    routeDirectionAlightStops: gtfsSchedule.routeDirectionAlightStops ?? {},
    routeDirectionPatterns: gtfsSchedule.routeDirectionPatterns ?? {},
  });
}
