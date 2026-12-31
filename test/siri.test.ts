import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseStopMonitoringResponse,
  parseVehicleMonitoringResponse,
} from "../src/mta/parse-siri";

function loadFixture(name: string): unknown {
  const file = path.join(import.meta.dirname, "fixtures", name);
  return JSON.parse(readFileSync(file, "utf8"));
}

describe("parseStopMonitoringResponse", () => {
  it("parses Victory Blvd fixture with SIM3C and schedule delta", () => {
    const body = loadFixture("stop-monitoring-200535-v2.json");
    const result = parseStopMonitoringResponse(body, "200535");

    expect(result.arrivals.length).toBeGreaterThan(0);
    const sim3c = result.arrivals.find((a) => a.routeShortName === "SIM3C");
    expect(sim3c).toBeDefined();
    expect(sim3c?.numberOfStopsAway).toBe(11);
    expect(sim3c?.minutesAway).not.toBeNull();
    expect(sim3c?.schedulePunctuality).toBeTruthy();
    expect(sim3c?.observationAgeSeconds).not.toBeNull();
  });

  it("marks a ProgressStatus cancellation as cancelled", () => {
    const body = loadFixture("stop-monitoring-200535-v2.json") as {
      Siri: { ServiceDelivery: { StopMonitoringDelivery: Array<{ MonitoredStopVisit: unknown[] }> } };
    };
    const visit = body.Siri.ServiceDelivery.StopMonitoringDelivery[0]!.MonitoredStopVisit[0] as {
      MonitoredVehicleJourney: { ProgressStatus?: string[] };
    };
    visit.MonitoredVehicleJourney.ProgressStatus = ["cancelled"];
    const result = parseStopMonitoringResponse(body, "200535");
    expect(result.arrivals.some((a) => a.trackingState === "cancelled")).toBe(true);
  });

  it("deduplicates service alerts by situation id", () => {
    const body = loadFixture("stop-monitoring-203614.json");
    const result = parseStopMonitoringResponse(body, "203614");
    const ids = result.alerts.map((a) => a.situationId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.alerts.length).toBeGreaterThan(0);
  });
});

describe("parseVehicleMonitoringResponse", () => {
  it("parses SIM3C vehicles with next stop metadata", () => {
    const body = loadFixture("vehicle-monitoring-SIM3C.json");
    const result = parseVehicleMonitoringResponse(body);

    expect(result.lineRef).toContain("SIM3C");
    expect(result.vehicles.length).toBeGreaterThan(0);
    expect(result.vehicles[0]?.currentStopName).toBeTruthy();
    expect(result.vehicles[0]?.directionId).toBe(1);
    expect(result.vehicles[0]?.observationAgeSeconds).not.toBeNull();
  });

  it("exposes the next stop id (agency prefix removed) and minutes away", () => {
    const body = loadFixture("vehicle-monitoring-SIM3C.json");
    const first = parseVehicleMonitoringResponse(body).vehicles[0];
    expect(first?.nextStopId).toBe("404206");
    expect(first?.minutesAway).toBe(0);
    for (const v of parseVehicleMonitoringResponse(body).vehicles) {
      expect(v.nextStopId === null || /^\d+$/.test(v.nextStopId)).toBe(true);
    }
  });

  it("aggregates all operator VehicleMonitoringDelivery blocks", () => {
    const body = loadFixture("vehicle-monitoring-operator-MTA.json");
    const result = parseVehicleMonitoringResponse(body);
    const shortNames = result.vehicles.map((v) => v.routeShortName);
    expect(shortNames).toContain("SIM3C");
    expect(shortNames).toContain("SIM31");
  });
});