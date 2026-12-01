import { describe, expect, it } from "vitest";
import { buildVehicleMonitoringOperatorUrl } from "../src/mta/client";

describe("buildVehicleMonitoringOperatorUrl", () => {
  it("requests operator-wide minimum detail feed", () => {
    const url = buildVehicleMonitoringOperatorUrl("MTA");
    expect(url.searchParams.get("version")).toBe("2");
    expect(url.searchParams.get("OperatorRef")).toBe("MTA");
    expect(url.searchParams.get("VehicleMonitoringDetailLevel")).toBe("minimum");
    expect(url.searchParams.get("LineRef")).toBeNull();
  });
});