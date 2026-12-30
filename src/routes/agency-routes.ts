import type { Context } from "hono";
import { listEnabledPublicAgencies } from "../../config/agencies";
import type { AppEnv } from "./api";

type AgencyCtx = Context<AppEnv>;

/** Built once per isolate: enabled flags only change on deploy. */
const AGENCIES_BODY = JSON.stringify({ agencies: listEnabledPublicAgencies() });

const AGENCIES_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "public, max-age=86400",
} as const;

export function agenciesHandler(c: AgencyCtx) {
  return c.body(AGENCIES_BODY, 200, AGENCIES_HEADERS);
}
