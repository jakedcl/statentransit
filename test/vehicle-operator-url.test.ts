import { describe, expect, it } from "vitest";
import { MTA_VEHICLE_MONITORING_DETAIL_LEVEL } from "../config/mta-upstream";
import { NETWORK_VEHICLE_OPERATOR_REFS } from "../config/network-map";
import { buildVehicleMonitoringOperatorUrl } from "../src/mta/client";

describe("buildVehicleMonitoringOperatorUrl", () => {
  it("requests operator-wide feed without LineRef", () => {
    const url = buildVehicleMonitoringOperatorUrl(NETWORK_VEHICLE_OPERATOR_REFS[0]);
    expect(url.searchParams.get("version")).toBe("2");
    expect(url.searchParams.get("OperatorRef")).toBe("MTA NYCT");
    expect(url.searchParams.get("VehicleMonitoringDetailLevel")).toBe(
      MTA_VEHICLE_MONITORING_DETAIL_LEVEL,
    );
    expect(url.searchParams.get("LineRef")).toBeNull();
  });
});