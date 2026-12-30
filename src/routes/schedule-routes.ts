import type { Context } from "hono";
import {
  formatNamespacedStopId,
  tryParseNamespacedStopId,
} from "../gtfs/agency-types";
import { cachedFetch } from "../mta/cache";
import {
  siferryDeparturesAtBucket,
  siferryDeparturesCacheKey,
  SIFERRY_DEPARTURES_TTL_SECONDS,
} from "../ferry/cache-keys";
import { siferrySchedule } from "../ferry/siferry-data";
import {
  nextSiferryDepartures,
  SIFERRY_AGENCY_ID,
  siferryTerminal,
} from "../ferry/siferry-schedule";
import { parseOptionalAtParam } from "../security/query-params";
import type { AppEnv } from "./api";

type ScheduleCtx = Context<AppEnv>;

const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 48;

function parseLimit(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return DEFAULT_LIMIT;
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (n < 1 || n > MAX_LIMIT) return null;
  return n;
}

function parseDestination(
  raw: string | undefined,
  originDestination: string | null,
): { ok: true; dest: string | null } | { ok: false; message: string } {
  if (raw === undefined || raw === "") {
    return { ok: true, dest: originDestination };
  }
  const parsed = tryParseNamespacedStopId(raw);
  if (!parsed || parsed.agencyId !== SIFERRY_AGENCY_ID) {
    return {
      ok: false,
      message: "direction must be a namespaced SI Ferry stop id (e.g. sif:whitehall).",
    };
  }
  return {
    ok: true,
    dest: formatNamespacedStopId(SIFERRY_AGENCY_ID, parsed.localStopId),
  };
}

export async function scheduleDeparturesHandler(c: ScheduleCtx) {
  const stopRaw = c.req.query("stopId");
  if (!stopRaw?.trim()) {
    return c.json(
      { error: "invalid_stop", message: "stopId required (e.g. sif:stgeorge)." },
      400,
    );
  }
  const parsedStop = tryParseNamespacedStopId(stopRaw);
  if (!parsedStop || parsedStop.agencyId !== SIFERRY_AGENCY_ID) {
    return c.json(
      {
        error: "invalid_stop",
        message: "stopId must be a namespaced SI Ferry terminal (sif:stgeorge or sif:whitehall).",
      },
      400,
    );
  }

  const agencyRaw = c.req.query("agency");
  if (agencyRaw && agencyRaw !== SIFERRY_AGENCY_ID) {
    return c.json(
      { error: "unknown_agency", message: "Only nyc-dot-siferry is available on this endpoint." },
      400,
    );
  }

  const terminal = siferryTerminal(siferrySchedule, stopRaw);
  if (!terminal) {
    return c.json(
      { error: "unknown_stop", message: `Unknown SI Ferry terminal ${stopRaw}.` },
      404,
    );
  }

  const limit = parseLimit(c.req.query("limit"));
  if (limit === null) {
    return c.json(
      { error: "invalid_limit", message: `limit must be an integer from 1 to ${MAX_LIMIT}.` },
      400,
    );
  }

  const destParsed = parseDestination(
    c.req.query("direction") ?? c.req.query("destinationStopId"),
    terminal.destinationStopId,
  );
  if (!destParsed.ok) {
    return c.json({ error: "invalid_direction", message: destParsed.message }, 400);
  }

  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }

  const at = atParsed.date;
  const cacheKey = siferryDeparturesCacheKey({
    stopId: terminal.stopId,
    limit,
    destinationStopId: destParsed.dest ?? "",
    atBucket: siferryDeparturesAtBucket(at),
  });

  return cachedFetch(
    new Request(cacheKey),
    async () => {
      const departures = nextSiferryDepartures(
        siferrySchedule,
        terminal.stopId,
        at,
        limit,
        destParsed.dest,
      );
      const destTerminal = destParsed.dest
        ? siferryTerminal(siferrySchedule, destParsed.dest)
        : null;
      const body = {
        agencyId: SIFERRY_AGENCY_ID,
        mode: "ferry",
        routeId: siferrySchedule.route.routeId,
        stopId: terminal.stopId,
        stopName: terminal.name,
        destinationStopId: destParsed.dest,
        destinationName: destTerminal?.name ?? null,
        timezone: "America/New_York",
        asOf: at.toISOString(),
        scheduleBuiltAt: siferrySchedule.builtAt,
        departures,
      };
      return new Response(JSON.stringify(body), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${SIFERRY_DEPARTURES_TTL_SECONDS}`,
        },
      });
    },
    SIFERRY_DEPARTURES_TTL_SECONDS,
  );
}
