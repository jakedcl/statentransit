import type { Context } from "hono";
import {
  DEFAULT_AGENCY_ID,
  tryGetAgency,
} from "../../config/agencies";
import {
  rateLimitByIp,
  retryAfterSeconds,
} from "./rate-limit";

type Ctx = Context;

/** Rate-limit namespace for one registry agency. Distinct ids never share a bucket. */
export function agencyLiveRateLimitNamespace(agencyId: string): string {
  return `live/${agencyId}`;
}

/**
 * `cost` = upstream fetches this request may trigger (batch: one per cache miss).
 * Pass `0` when the Worker cache already has a fresh answer and no upstream call is needed.
 * Buckets are keyed by registry `agency.id`, so ferry traffic cannot throttle MTA.
 */
export async function gateAgencyLiveTraffic(
  c: Ctx,
  agencyId: string,
  cost = 1,
): Promise<Response | null> {
  if (cost <= 0) return null;
  const agency = tryGetAgency(agencyId);
  if (!agency) {
    return c.json({ error: "unknown_agency" }, 400);
  }
  const limited = await rateLimitByIp(c.req.raw, {
    limit: agency.liveRateLimitPerMinute,
    windowSeconds: 60,
    namespace: agencyLiveRateLimitNamespace(agency.id),
    cost,
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json({ error: "rate_limited", retryAfter }, 429);
  }
  return null;
}

export async function gateMtaLiveTraffic(
  c: Ctx,
  cost = 1,
): Promise<Response | null> {
  return gateAgencyLiveTraffic(c, DEFAULT_AGENCY_ID, cost);
}

export async function gateRoutesNearbyTraffic(
  c: Ctx,
): Promise<Response | null> {
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 60,
    windowSeconds: 60,
    namespace: "routes-nearby",
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json({ error: "rate_limited", retryAfter }, 429);
  }
  return null;
}
