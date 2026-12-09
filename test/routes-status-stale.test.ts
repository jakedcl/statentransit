import { describe, expect, it } from "vitest";
import { routesStatusHandler } from "../src/routes/route-routes";

describe("/api/routes/status when schedule is expired", () => {
  it("returns scheduleReliable false and empty routes for dates past coverage", async () => {
    const res = routesStatusHandler({
      req: {
        query: (key: string) => (key === "at" ? "2027-01-03T17:00:00-05:00" : undefined),
      },
      json: (body: unknown) => ({ body }),
    } as never);
    const payload = (res as { body: Record<string, unknown> }).body;
    expect(payload.scheduleReliable).toBe(false);
    expect(payload.routes).toEqual([]);
  });
});