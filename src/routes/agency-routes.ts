import type { Context } from "hono";
import {
  listEnabledAgencies,
  type AgencyDef,
  type TransitMode,
} from "../../config/agencies";
import type { AppEnv } from "./api";

type AgencyCtx = Context<AppEnv>;

export type AgencyListItem = {
  id: string;
  name: string;
  mode: TransitMode;
  enabled: boolean;
  attribution: string;
  fareNote: string | null;
};

function toPublicAgency(agency: AgencyDef): AgencyListItem {
  return {
    id: agency.id,
    name: agency.name,
    mode: agency.mode,
    enabled: agency.enabled,
    attribution: agency.attribution,
    fareNote: agency.defaultFareNote ?? null,
  };
}

/** Built once from the registry; this payload only changes on deploy. */
const ENABLED_AGENCIES_BODY = {
  agencies: listEnabledAgencies().map(toPublicAgency),
};

export function agenciesHandler(c: AgencyCtx) {
  c.header("Cache-Control", "public, max-age=3600");
  return c.json(ENABLED_AGENCIES_BODY);
}
