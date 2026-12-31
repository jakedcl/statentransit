import type { Context } from "hono";
import { getAgency } from "../../config/agencies";
import { nycFerryLivePayload } from "../ferry/nyc-ferry-live";
import { loadNycFerryRt, nycferryRtCacheMiss } from "../ferry/nyc-ferry-rt";
import { NYCFERRY_AGENCY_ID } from "../ferry/nyc-ferry-schedule";
import { isAllowedBrowserRequest } from "../security/origin";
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
 * NYC Ferry trip updates for the planner.
 * Reuses the 25 s decoded cache. `trips: null` means the feed failed.
 */
export async function ferryLiveHandler(c: FerryCtx) {
  if (!isAllowedBrowserRequest(c.req.raw)) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (!getAgency(NYCFERRY_AGENCY_ID).enabled) {
    return c.json({ error: "agency_disabled", message: "NYC Ferry is not enabled." }, 404);
  }

  const miss = await nycferryRtCacheMiss("tripupdate");
  if (miss) {
    const blocked = await gateAgencyLiveTraffic(c, NYCFERRY_AGENCY_ID, 1);
    if (blocked) return blocked;
  }

  const snapshot = await loadNycFerryRt("tripupdate", c.env, waitUntilFrom(c));
  return c.json(nycFerryLivePayload(snapshot), 200, {
    "Cache-Control": "public, max-age=25",
  });
}
