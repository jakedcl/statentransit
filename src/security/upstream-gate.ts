import type { Context } from "hono";
import {
  rateLimitByIp,
  retryAfterSeconds,
} from "./rate-limit";

type Ctx = Context;

/**
 * `cost` = upstream MTA fetches this request may trigger (batch: one per cache miss).
 * Pass `0` when the Worker cache already has a fresh answer and no upstream call is needed.
 */
export async function gateMtaLiveTraffic(
  c: Ctx,
  cost = 1,
): Promise<Response | null> {
  if (cost <= 0) return null;
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 180,
    windowSeconds: 60,
    namespace: "mta-live",
    cost,
  });
  if (!limited.ok) {
    const retryAfter = retryAfterSeconds(limited);
    c.header("Retry-After", String(retryAfter));
    return c.json({ error: "rate_limited", retryAfter }, 429);
  }
  return null;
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