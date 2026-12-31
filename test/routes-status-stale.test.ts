import { describe, expect, it } from "vitest";
import { routesStatusHandler } from "../src/routes/route-routes";
import { dateAddDaysYmd } from "../src/gtfs/route-status-core";
import { gtfsSchedule } from "../src/gtfs/schedule-data";
import { scheduleCoverageFromBundle } from "../src/gtfs/schedule-coverage";

describe("/api/routes/status when schedule is expired", () => {
  it("returns scheduleReliable false and empty routes for dates past coverage", async () => {
    const { coverageEndYmd } = scheduleCoverageFromBundle(gtfsSchedule);
    const staleYmd = dateAddDaysYmd(coverageEndYmd, 1);
    const at = `${staleYmd.slice(0, 4)}-${staleYmd.slice(4, 6)}-${staleYmd.slice(6, 8)}T17:00:00.000Z`;
    const res = routesStatusHandler({
      req: {
        query: (key: string) => (key === "at" ? at : undefined),
      },
      json: (body: unknown) => ({ body }),
    } as never);
    const payload = (res as { body: Record<string, unknown> }).body;
    expect(payload.scheduleReliable).toBe(false);
    expect(payload.routes).toEqual([]);
  });
});
