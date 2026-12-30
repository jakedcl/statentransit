import type { Context } from "hono";
import { getAgency } from "../../config/agencies";
import { NYCFERRY_AGENCY_ID } from "../ferry/nyc-ferry-schedule";
import { loadNycFerryRt, nycferryRtCacheMiss } from "../ferry/nyc-ferry-rt";
import { gateAgencyLiveTraffic } from "../security/upstream-gate";
import type { AppEnv } from "./api";

type FerryCtx = Context<AppEnv>;

function waitUntilFrom(c: FerryCtx): ((work: Promise<unknown>) => void) | undefined {
  try {
    return (work) => c.executionCtx.waitUntil(work);
  } catch {
    return undefined;
  }
}

/**
 * Cached NYC Ferry GTFS-RT vehicle positions.
 * One protobuf fetch per colo per TTL; the client never talks to Connexionz.
 */
export async function ferryVehiclesHandler(c: FerryCtx) {
  const agencyRaw = c.req.query("agency") ?? NYCFERRY_AGENCY_ID;
  if (agencyRaw !== NYCFERRY_AGENCY_ID) {
    return c.json(
      { error: "unknown_agency", message: "Only NYC Ferry publishes live boat positions." },
      400,
    );
  }
  if (!getAgency(NYCFERRY_AGENCY_ID).enabled) {
    return c.json({ error: "agency_disabled", message: "NYC Ferry is not enabled." }, 404);
  }

  const miss = await nycferryRtCacheMiss("vehicleposition");
  if (miss) {
    const blocked = await gateAgencyLiveTraffic(c, NYCFERRY_AGENCY_ID, 1);
    if (blocked) return blocked;
  }

  const snapshot = await loadNycFerryRt("vehicleposition", c.env, waitUntilFrom(c));
  const vehicles = (snapshot?.vehicles ?? [])
    .filter((vehicle) => vehicle.lat != null && vehicle.lon != null)
    .map((vehicle) => ({
      vehicleId: vehicle.vehicleId,
      tripId: vehicle.tripId,
      routeId: vehicle.routeId,
      label: vehicle.label,
      lat: vehicle.lat as number,
      lon: vehicle.lon as number,
      bearing: vehicle.bearing,
    }));

  return c.json(
    {
      agencyId: NYCFERRY_AGENCY_ID,
      fetchedAt: snapshot?.fetchedAt ?? new Date().toISOString(),
      vehicles,
    },
    200,
    {
      "Cache-Control": "public, max-age=25",
    },
  );
}
