/**
 * Maps MTA request paths (without query) to bundled test fixtures when no API key is set.
 */
export const FIXTURE_MAP: Record<string, string> = {
  "/api/siri/stop-monitoring.json:MTA_200535": "stop-monitoring-200535-v2",
  "/api/siri/stop-monitoring.json:MTA_203614": "stop-monitoring-203614",
  "/api/2/siri/stop-monitoring.json:MTA_200535": "stop-monitoring-200535-v2",
  "/api/2/siri/stop-monitoring.json:MTA_203614": "stop-monitoring-203614",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM3C": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM3": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM31": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM33": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM33C": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM34": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:MTA NYCT_SIM35": "vehicle-monitoring-SIM3C",
  "/api/siri/vehicle-monitoring.json:operator=MTA NYCT":
    "vehicle-monitoring-operator-MTA",
  "/api/siri/vehicle-monitoring.json:operator=MTA":
    "vehicle-monitoring-operator-MTA",
  "/api/where/stop/MTA_200535.json": "stop-200535",
  "/api/where/stop/MTA_203614.json": "stop-200535",
  "/api/where/stops-for-route/MTA NYCT_SIM3C.json": "stops-for-route-SIM3C",
};

export function fixtureFileName(pathKey: string): string | null {
  return FIXTURE_MAP[pathKey] ?? null;
}