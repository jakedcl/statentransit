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
  });
});