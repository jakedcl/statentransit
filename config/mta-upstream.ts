/** Shared timeout for MTA Bus Time JSON fetches (Worker upstream). */
export const MTA_UPSTREAM_TIMEOUT_MS = 8_000;

/**
 * Agency-wide vehicle feed can take 10–20s on a cold miss; stay above that so we
 * finish instead of aborting at the client’s default 15s.
 */
export const MTA_OPERATOR_VEHICLE_TIMEOUT_MS = 25_000;

/** Browser timeout for `GET /api/vehicles` (includes a slow Worker cache miss). */
export const NETWORK_VEHICLES_CLIENT_TIMEOUT_MS = 25_000;

/**
 * SIRI v2 detail for operator-wide vehicle monitoring (~50% smaller than `normal`).
 * @see https://bustime.mta.info/developers/siri/vehicle-monitoring/
 */
export const MTA_VEHICLE_MONITORING_DETAIL_LEVEL = "minimum" as const;