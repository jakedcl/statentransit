import type { Context } from "hono";
import { usingFixtureMode } from "../mta/load-fixture";
import { gtfsSchedule } from "../gtfs/schedule-data";
import { scheduleCoverageForApi } from "../gtfs/schedule-coverage";
import { siferrySchedule } from "../ferry/siferry-data";
import { siferryGeoPayload } from "../ferry/siferry-geo";
import { nycferrySchedule } from "../ferry/nyc-ferry-data";
import { nycferryGeoPayload } from "../ferry/nyc-ferry-geo";
import { pathSchedule } from "../path/path-data";
import { pathGeoPayload } from "../path/path-geo";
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
    agencies: {
      siferry: {
        ok: siferrySchedule.terminals.length === 2,
        builtAt: siferrySchedule.builtAt,
      },
      nycferry: {
        ok: nycferrySchedule.terminals.some((s) => s.localStopId === "137"),
        builtAt: nycferrySchedule.builtAt,
      },
      path: {
        ok: pathSchedule.stations.some((s) => s.shortCode === "WTC"),
        builtAt: pathSchedule.builtAt,
      },
    },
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
    agencies: {
      ...siferryGeoPayload(siferrySchedule),
      ...nycferryGeoPayload(nycferrySchedule),
      ...pathGeoPayload(pathSchedule),
    },
  });
}