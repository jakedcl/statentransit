import type { Context } from "hono";
import {
  formatNamespacedStopId,
  tryParseNamespacedStopId,
} from "../gtfs/agency-types";
import { cachedFetch } from "../mta/cache";
import {
  nycferryDeparturesAtBucket,
  nycferryDeparturesCacheKey,
  NYCFERRY_DEPARTURES_TTL_SECONDS,
  pathDeparturesAtBucket,
  pathDeparturesCacheKey,
  PATH_DEPARTURES_TTL_SECONDS,
  siferryDeparturesAtBucket,
  siferryDeparturesCacheKey,
  SIFERRY_DEPARTURES_TTL_SECONDS,
} from "../ferry/cache-keys";
import { mergeNycFerryDepartures } from "../ferry/nyc-ferry-merge";
import { loadNycFerryRt, nycferryRtCacheMiss } from "../ferry/nyc-ferry-rt";
import { nycferrySchedule } from "../ferry/nyc-ferry-data";
import {
  nextNycFerryDepartures,
  NYCFERRY_AGENCY_ID,
  nycferryStop,
} from "../ferry/nyc-ferry-schedule";
import { siferrySchedule } from "../ferry/siferry-data";
import {
  nextSiferryDepartures,
  SIFERRY_AGENCY_ID,
  siferryTerminal,
} from "../ferry/siferry-schedule";
import { pathEngine, pathSchedule } from "../path/path-data";
import {
  nextPathDepartures,
  PATH_AGENCY_ID,
  pathStation,
  resolvePathHeadsign,
} from "../path/path-schedule";
import { parseOptionalAtParam } from "../security/query-params";
import { gateAgencyLiveTraffic } from "../security/upstream-gate";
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
  agencyId: string,
  originDestination: string | null,
  example: string,
): { ok: true; dest: string | null } | { ok: false; message: string } {
  if (raw === undefined || raw === "") {
    return { ok: true, dest: originDestination };
  }
  const parsed = tryParseNamespacedStopId(raw);
  if (!parsed || parsed.agencyId !== agencyId) {
    return {
      ok: false,
      message: `direction must be a namespaced stop id (e.g. ${example}).`,
    };
  }
  return {
    ok: true,
    dest: formatNamespacedStopId(agencyId, parsed.localStopId),
  };
}

function waitUntilFrom(c: ScheduleCtx): ((work: Promise<unknown>) => void) | undefined {
  try {
    return (work) => c.executionCtx.waitUntil(work);
  } catch {
    return undefined;
  }
}

async function ferryLiveAllowed(c: ScheduleCtx, cost: number): Promise<boolean> {
  if (cost <= 0) return true;
  const blocked = await gateAgencyLiveTraffic(c, NYCFERRY_AGENCY_ID, cost);
  return !blocked;
}

async function siferryDepartures(c: ScheduleCtx, stopRaw: string) {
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
      { error: "unknown_agency", message: "agency does not match this SI Ferry stop." },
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
    SIFERRY_AGENCY_ID,
    terminal.destinationStopId,
    "sif:whitehall",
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
        departures: departures.map((row) => ({ ...row, status: "scheduled" as const })),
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

async function nycferryDepartures(c: ScheduleCtx, stopRaw: string) {
  const parsedStop = tryParseNamespacedStopId(stopRaw);
  if (!parsedStop || parsedStop.agencyId !== NYCFERRY_AGENCY_ID) {
    return c.json(
      {
        error: "invalid_stop",
        message: "stopId must be a namespaced NYC Ferry stop (e.g. nycf:137).",
      },
      400,
    );
  }

  const agencyRaw = c.req.query("agency");
  if (agencyRaw && agencyRaw !== NYCFERRY_AGENCY_ID) {
    return c.json(
      { error: "unknown_agency", message: "agency does not match this NYC Ferry stop." },
      400,
    );
  }

  const stop = nycferryStop(nycferrySchedule, stopRaw);
  if (!stop) {
    return c.json(
      { error: "unknown_stop", message: `Unknown NYC Ferry stop ${stopRaw}.` },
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
    NYCFERRY_AGENCY_ID,
    null,
    "nycf:138",
  );
  if (!destParsed.ok) {
    return c.json({ error: "invalid_direction", message: destParsed.message }, 400);
  }
  if (destParsed.dest && !nycferryStop(nycferrySchedule, destParsed.dest)) {
    return c.json(
      { error: "unknown_stop", message: `Unknown NYC Ferry stop ${destParsed.dest}.` },
      404,
    );
  }

  const atRaw = c.req.query("at");
  const atParsed = parseOptionalAtParam(atRaw);
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }

  const at = atParsed.date;
  const live = atRaw === undefined || atRaw === "";
  const cacheKey = nycferryDeparturesCacheKey({
    stopId: stop.stopId,
    limit,
    destinationStopId: destParsed.dest ?? "",
    atBucket: nycferryDeparturesAtBucket(at),
    live,
  });

  return cachedFetch(
    new Request(cacheKey),
    async () => {
      const scheduled = nextNycFerryDepartures(
        nycferrySchedule,
        stop.stopId,
        at,
        Math.min(MAX_LIMIT, Math.max(limit * 3, limit + 6)),
        destParsed.dest,
      );

      let tripUpdates = null;
      let vehicles = null;
      if (live) {
        const tuMiss = await nycferryRtCacheMiss("tripupdate");
        const vpMiss = await nycferryRtCacheMiss("vehicleposition");
        const allowed = await ferryLiveAllowed(c, (tuMiss ? 1 : 0) + (vpMiss ? 1 : 0));
        if (allowed) {
          const waitUntil = waitUntilFrom(c);
          [tripUpdates, vehicles] = await Promise.all([
            loadNycFerryRt("tripupdate", c.env, waitUntil),
            loadNycFerryRt("vehicleposition", c.env, waitUntil),
          ]);
        }
      }

      const departures = mergeNycFerryDepartures(
        scheduled,
        tripUpdates,
        vehicles,
        at,
        limit,
      );
      const destStop = destParsed.dest
        ? nycferryStop(nycferrySchedule, destParsed.dest)
        : null;
      const routeIds = [...new Set(departures.map((d) => d.routeId).filter(Boolean))];
      const body = {
        agencyId: NYCFERRY_AGENCY_ID,
        mode: "ferry",
        routeId: routeIds.length === 1 ? routeIds[0] : null,
        stopId: stop.stopId,
        stopName: stop.name,
        destinationStopId: destParsed.dest,
        destinationName: destStop?.name ?? null,
        timezone: "America/New_York",
        asOf: at.toISOString(),
        scheduleBuiltAt: nycferrySchedule.builtAt,
        realtime: live && tripUpdates ? "ok" : live ? "unavailable" : "skipped",
        departures,
      };
      return new Response(JSON.stringify(body), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${NYCFERRY_DEPARTURES_TTL_SECONDS}`,
        },
      });
    },
    NYCFERRY_DEPARTURES_TTL_SECONDS,
  );
}

async function pathDepartures(c: ScheduleCtx, stopRaw: string) {
  const parsedStop = tryParseNamespacedStopId(stopRaw);
  if (!parsedStop || parsedStop.agencyId !== PATH_AGENCY_ID) {
    return c.json(
      {
        error: "invalid_stop",
        message: "stopId must be a namespaced PATH station (e.g. path:place_WTC or path:WTC).",
      },
      400,
    );
  }

  const agencyRaw = c.req.query("agency");
  if (agencyRaw && agencyRaw !== PATH_AGENCY_ID) {
    return c.json(
      { error: "unknown_agency", message: "agency does not match this PATH station." },
      400,
    );
  }

  const station = pathStation(pathSchedule, stopRaw);
  if (!station) {
    return c.json(
      { error: "unknown_stop", message: `Unknown PATH station ${stopRaw}.` },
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

  const destRaw = c.req.query("direction") ?? c.req.query("destinationStopId");
  let destStopId: string | null = null;
  if (destRaw) {
    const destStation = pathStation(
      pathSchedule,
      destRaw.includes(":") ? destRaw : `path:${destRaw}`,
    );
    if (!destStation) {
      return c.json(
        {
          error: "invalid_direction",
          message: "direction must be a PATH station id (e.g. path:place_NWK or path:NWK).",
        },
        400,
      );
    }
    destStopId = destStation.stopId;
  }

  const headsignRaw = c.req.query("headsign");
  const headsign = resolvePathHeadsign(headsignRaw);
  if (headsignRaw && !headsign) {
    return c.json(
      { error: "invalid_headsign", message: "headsign must be a PATH terminal name." },
      400,
    );
  }

  const atParsed = parseOptionalAtParam(c.req.query("at"));
  if (!atParsed.ok) {
    return c.json({ error: "invalid_at", message: atParsed.message }, 400);
  }

  const at = atParsed.date;
  const cacheKey = pathDeparturesCacheKey({
    stopId: station.stopId,
    limit,
    destinationStopId: destStopId ?? "",
    headsign: headsign ?? "",
    atBucket: pathDeparturesAtBucket(at),
  });

  return cachedFetch(
    new Request(cacheKey),
    async () => {
      const departures = nextPathDepartures(
        pathSchedule,
        station.stopId,
        at,
        limit,
        destStopId,
        headsign,
        pathEngine,
      );
      const destStation = destStopId ? pathStation(pathSchedule, destStopId) : null;
      const routeIds = [...new Set(departures.map((d) => d.routeId).filter(Boolean))];
      const body = {
        agencyId: PATH_AGENCY_ID,
        mode: "rail",
        routeId: routeIds.length === 1 ? routeIds[0] : null,
        stopId: station.stopId,
        stopName: station.name,
        destinationStopId: destStopId,
        destinationName: destStation?.name ?? null,
        headsign,
        timezone: "America/New_York",
        asOf: at.toISOString(),
        scheduleBuiltAt: pathSchedule.builtAt,
        departures: departures.map((row) => ({ ...row, status: "scheduled" as const })),
      };
      return new Response(JSON.stringify(body), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${PATH_DEPARTURES_TTL_SECONDS}`,
        },
      });
    },
    PATH_DEPARTURES_TTL_SECONDS,
  );
}

export async function scheduleDeparturesHandler(c: ScheduleCtx) {
  const stopRaw = c.req.query("stopId");
  if (!stopRaw?.trim()) {
    return c.json(
      {
        error: "invalid_stop",
        message: "stopId required (e.g. sif:stgeorge, nycf:137, or path:place_WTC).",
      },
      400,
    );
  }
  const parsedStop = tryParseNamespacedStopId(stopRaw);
  if (!parsedStop) {
    return c.json(
      {
        error: "invalid_stop",
        message:
          "stopId must be a namespaced ferry or PATH stop (sif:stgeorge, nycf:137, or path:place_WTC).",
      },
      400,
    );
  }
  if (parsedStop.agencyId === SIFERRY_AGENCY_ID) {
    return siferryDepartures(c, stopRaw);
  }
  if (parsedStop.agencyId === NYCFERRY_AGENCY_ID) {
    return nycferryDepartures(c, stopRaw);
  }
  if (parsedStop.agencyId === PATH_AGENCY_ID) {
    return pathDepartures(c, stopRaw);
  }
  return c.json(
    {
      error: "invalid_stop",
      message: "stopId must be a namespaced SI Ferry, NYC Ferry, or PATH stop.",
    },
    400,
  );
}
