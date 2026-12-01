import { describe, expect, it } from "vitest";
import { loadFixture } from "../src/mta/load-fixture";
import { parseVehicleMonitoringResponse } from "../src/mta/parse-siri";
import { toCompactVehicle } from "../src/mta/compact-vehicles";

describe("network vehicle bundle parsing", () => {
  it("produces compact coords from SIM3C fixture", async () => {
    const body = await loadFixture("vehicle-monitoring-SIM3C");
    expect(body).toBeTruthy();
    const parsed = parseVehicleMonitoringResponse(body);
    const compact = parsed.vehicles
      .map((v) => toCompactVehicle(v))
      .filter((v) => v !== null);
    expect(compact.length).toBeGreaterThan(0);
    expect(compact[0]?.lat).toBeTypeOf("number");
    expect(compact[0]?.lon).toBeTypeOf("number");
  });
});