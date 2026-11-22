import stop200535 from "../../test/fixtures/stop-200535.json";
import stopMonitoring200535 from "../../test/fixtures/stop-monitoring-200535-v2.json";
import stopMonitoring203614 from "../../test/fixtures/stop-monitoring-203614.json";
import vehicleMonitoringSim3c from "../../test/fixtures/vehicle-monitoring-SIM3C.json";
import type { MtaEnv } from "./client";

const FIXTURES: Record<string, unknown> = {
  "stop-monitoring-200535-v2": stopMonitoring200535,
  "stop-monitoring-203614": stopMonitoring203614,
  "vehicle-monitoring-SIM3C": vehicleMonitoringSim3c,
  "stop-200535": stop200535,
};

export async function loadFixture<T>(name: string): Promise<T | null> {
  const data = FIXTURES[name];
  return (data as T) ?? null;
}

export function usingFixtureMode(env: MtaEnv): boolean {
  return !env.MTA_BUSTIME_API_KEY?.trim();
}