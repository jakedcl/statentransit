import type { Context } from "hono";
import { getAgency, getDefaultAgency } from "../../config/agencies";
import {
  rateLimitByIp,
  retryAfterSeconds,
} from "./rate-limit";

type Ctx = Context;

export function liveRateLimitNamespace(agencyId: string): string {
  return `${getAgency(agencyId).id}-live`;
}

export function nearbyRateLimitNamespace(agencyId: string): string {
  return `${getAgency(agencyId).id}-nearby`;
}

async function gateBucket(
  c: Ctx,
  opts: { limit: number; namespace: string; cost: number },
): Promise<Response | null> {
  if (opts.cost <= 0) return null;
  const limited = await rateLimitByIp(c.req.raw, {
    limit: opts.limit,
    windowSeconds: 60,
    namespace: opts.namespace,
    cost: opts.cost,
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json({ error: "rate_limited", retryAfter }, 429);
  }
  return null;
}

/**
 * `cost` = upstream fetches this request may trigger (batch: one per cache miss).
 * Pass `0` when the Worker cache already has a fresh answer and no upstream call is needed.
 * Buckets are keyed by registry `agency.id`, so one agency cannot throttle another.
 */
export async function gateUpstreamTraffic(
  c: Ctx,
  agencyId: string,
  cost = 1,
): Promise<Response | null> {
  const agency = getAgency(agencyId);
  return gateBucket(c, {
    limit: agency.liveRateLimitPerMinute,
    namespace: liveRateLimitNamespace(agency.id),
    cost,
  });
}

/** Default-agency live traffic. Same 180/min MTA budget as before, keyed by agency.id. */
export async function gateMtaLiveTraffic(
  c: Ctx,
  cost = 1,
): Promise<Response | null> {
  return gateUpstreamTraffic(c, getDefaultAgency().id, cost);
}

export async function gateRoutesNearbyTraffic(
  c: Ctx,
  agencyId: string = getDefaultAgency().id,
): Promise<Response | null> {
  const agency = getAgency(agencyId);
  return gateBucket(c, {
    limit: agency.nearbyRateLimitPerMinute,
    namespace: nearbyRateLimitNamespace(agency.id),
    cost: 1,
  });
}

/**
 * Run one agency's upstream work without letting its failure escape into another
 * agency's payload. Callers keep serving the healthy agency.
 */
export async function isolateAgencyFailure<T>(
  work: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: "upstream" }> {
  try {
    return { ok: true, value: await work() };
  } catch {
    return { ok: false, error: "upstream" };
  }
}
