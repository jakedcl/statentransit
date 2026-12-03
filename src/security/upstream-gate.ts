import type { Context } from "hono";
import {
  rateLimitByIp,
  retryAfterSeconds,
} from "./rate-limit";

type Ctx = Context;

/** `cost` = upstream MTA fetches this request may trigger (batch stop monitoring charges one per stop). */
export async function gateMtaLiveTraffic(
  c: Ctx,
  cost = 1,
): Promise<Response | null> {
  const limited = await rateLimitByIp(c.req.raw, {
    limit: 90,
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
    limit: 30,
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