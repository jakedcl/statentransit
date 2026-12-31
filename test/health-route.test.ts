import { describe, expect, it } from "vitest";
import { healthHandler } from "../src/routes/misc-routes";

describe("/api/health", () => {
  it("exposes schedule build and coverage fields", async () => {
    const res = healthHandler({
      env: {},
      json: (body: unknown) => ({ body }),
    } as never);
    const payload = (res as { body: Record<string, unknown> }).body;
    expect(payload.ok).toBe(true);
    expect(typeof payload.scheduleBuiltAt).toBe("string");
    expect(typeof payload.scheduleCoverageEnd).toBe("string");
    expect(typeof payload.scheduleReliable).toBe("boolean");
    const agencies = payload.agencies as {
      siferry: { builtAt: string; feedEndDate: string };
      nycferry: { builtAt: string; feedEndDate: string };
    };
    expect(agencies.siferry.feedEndDate).toMatch(/^\d{8}$/);
    expect(agencies.nycferry.feedEndDate).toMatch(/^\d{8}$/);
    expect(agencies.siferry.builtAt).toBeTruthy();
    expect(agencies.nycferry.builtAt).toBeTruthy();
  });
});