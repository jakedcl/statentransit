#!/usr/bin/env node
/**
 * Build planner pattern files from a raw GTFS directory.
 *
 * Writes `shared/planner` RawNet JSON: firstDate, feeds, stops, routes,
 * service bitstrings, and patterns with time profiles, noBoard/noExit
 * positions, and trips `[service, start, profile, id]`.
 *
 * Usage:
 *   node scripts/net-patterns.mjs --agency mta-nyct-sim --from-dir <gtfs>
 *   node scripts/net-patterns.mjs --agency nyc-dot-siferry --from-dir <gtfs>
 *   node scripts/net-patterns.mjs --agency nyc-ferry --from-dir <gtfs>
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { isOnStatenIsland } from "../config/borough.ts";
import { dropHomeboundIslandPickups } from "./gtfs-stop-service.mjs";
import { parseCsv } from "./gtfs-csv.mjs";

/** @typedef {import("../shared/planner/types.ts").RawNet} RawNet */
/** @typedef {import("../shared/planner/types.ts").Pattern} Pattern */
/** @typedef {import("../shared/planner/types.ts").Stop} Stop */
/** @typedef {import("../shared/planner/types.ts").Route} Route */

const DAY_FIELDS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const NET_AGENCY_FILES = {
  "mta-nyct-sim": "src/data/net/mta-nyct-sim.json",
  "nyc-dot-siferry": "src/data/net/nyc-dot-siferry.json",
  "nyc-ferry": "src/data/net/nyc-ferry.json",
};

const SHUTTLE_ROUTE_IDS = new Set(["RES", "RWS"]);
const DROP_RATIO = 0.3;

export function gtfsTimeToWholeMinutes(time) {
  const [h, m, s] = String(time ?? "").split(":").map(Number);
  if (![h, m].every(Number.isFinite)) return null;
  return h * 60 + m + Math.floor((s || 0) / 60);
}

function ymdParts(ymd) {
  return [Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))];
}

function dayMaskIndex(ymd) {
  const [y, m, d] = ymdParts(ymd);
  return (new Date(Date.UTC(y, m, d)).getUTCDay() + 6) % 7;
}

function addDaysYmd(ymd, days) {
  const [y, m, d] = ymdParts(ymd);
  const dt = new Date(Date.UTC(y, m, d + days));
  return `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function nyTodayYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}${get("month")}${get("day")}`;
}

function hexColor(value, fallback) {
  const raw = String(value || fallback).replace(/^#/, "");
  return `#${raw}`;
}

function findGtfsRoot(dir) {
  if (existsSync(join(dir, "stops.txt")) && existsSync(join(dir, "trips.txt"))) {
    return dir;
  }
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir)) {
    const child = join(dir, name);
    if (statSync(child).isDirectory()) {
      const found = findGtfsRoot(child);
      if (found) return found;
    }
  }
  return null;
}

function readTable(gtfsDir, name, { optional = false } = {}) {
  const path = join(gtfsDir, name);
  if (!existsSync(path)) {
    if (optional) return [];
    throw new Error(`Missing ${name} in ${gtfsDir}`);
  }
  return parseCsv(readFileSync(path, "utf8"));
}

function calendarRecord(row, added, removed) {
  return {
    days: DAY_FIELDS.map((d) => (row?.[d] === "1" ? "1" : "0")).join(""),
    start: row?.start_date ?? "",
    end: row?.end_date ?? "",
    added: [...added].sort(),
    removed: [...removed].sort(),
  };
}

function serviceRunsOn(cal, ymd) {
  if (!cal) return false;
  if (cal.added.includes(ymd)) return true;
  if (cal.removed.includes(ymd)) return false;
  if (!cal.start || !cal.end) return false;
  return ymd >= cal.start && ymd <= cal.end && cal.days[dayMaskIndex(ymd)] === "1";
}

function serviceDates(cal) {
  const dates = new Set(cal.added);
  if (cal.start && cal.end && cal.start <= cal.end) {
    for (let ymd = cal.start; ymd <= cal.end; ymd = addDaysYmd(ymd, 1)) {
      if (serviceRunsOn(cal, ymd)) dates.add(ymd);
    }
  }
  for (const ymd of cal.removed) dates.delete(ymd);
  return dates;
}

function calendarsFromTables(calendar, calendarDates) {
  const adds = new Map();
  const removes = new Map();
  for (const row of calendarDates) {
    const target = Number(row.exception_type) === 1 ? adds : removes;
    let set = target.get(row.service_id);
    if (!set) target.set(row.service_id, (set = new Set()));
    set.add(row.date);
  }
  const out = {};
  const ids = new Set([
    ...calendar.map((c) => c.service_id),
    ...adds.keys(),
    ...removes.keys(),
  ]);
  for (const id of ids) {
    const row = calendar.find((c) => c.service_id === id);
    out[id] = calendarRecord(row, adds.get(id) ?? [], removes.get(id) ?? []);
  }
  return out;
}

function datesCovered(calendars) {
  const dates = new Set();
  for (const cal of Object.values(calendars)) {
    for (const ymd of serviceDates(cal)) dates.add(ymd);
  }
  return dates;
}

function throughDate(calendars) {
  let max = "";
  for (const ymd of datesCovered(calendars)) {
    if (ymd > max) max = ymd;
  }
  return max;
}

function tripCountOf(net) {
  return (net.patterns ?? []).reduce((n, p) => n + (p.trips?.length ?? 0), 0);
}

function sortedObject(entries) {
  const out = {};
  for (const key of Object.keys(entries).sort()) out[key] = entries[key];
  return out;
}

function patternSortKey(pattern) {
  return [
    pattern.route,
    pattern.dir,
    pattern.sign,
    pattern.stops.join("|"),
    (pattern.noBoard ?? []).join(","),
    (pattern.noExit ?? []).join(","),
  ].join("\t");
}

function tripSortKey(trip) {
  return `${trip[0]}\t${String(trip[1]).padStart(5, "0")}\t${trip[3] ?? ""}`;
}

function dashedYmd(ymd) {
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
}

function compactYmd(value) {
  return String(value ?? "").replaceAll("-", "");
}

function firstCoveredDate(calendars) {
  let min = "";
  for (const ymd of datesCovered(calendars)) {
    if (!min || ymd < min) min = ymd;
  }
  return min;
}

/** @returns {RawNet} */
function toRawNet(net) {
  const used = [
    ...new Set(net.patterns.flatMap((pattern) => pattern.trips.map((trip) => trip[0]))),
  ].sort();
  const usedCalendars = {};
  for (const id of used) {
    if (!net.calendars[id]) throw new Error(`${net.agency} trip service ${id} has no calendar`);
    usedCalendars[id] = net.calendars[id];
  }
  const firstDate = firstCoveredDate(usedCalendars);
  const through = throughDate(usedCalendars);
  if (!firstDate || !through) {
    throw new Error(`${net.agency} planner net has no service dates`);
  }
  const services = [];
  const indexByBits = new Map();
  const indexById = new Map();
  for (const id of used) {
    const cal = net.calendars[id];
    let bits = "";
    for (let ymd = firstDate; ymd <= through; ymd = addDaysYmd(ymd, 1)) {
      bits += serviceRunsOn(cal, ymd) ? "1" : "0";
    }
    let index = indexByBits.get(bits);
    if (index === undefined) {
      index = services.length;
      services.push(bits);
      indexByBits.set(bits, index);
    }
    indexById.set(id, index);
  }
  const patterns = net.patterns.map((pattern) => ({
    ...pattern,
    trips: pattern.trips
      .map((trip) => [indexById.get(trip[0]), trip[1], trip[2], trip[3]])
      .sort((a, b) => tripSortKey(a).localeCompare(tripSortKey(b))),
  }));
  return {
    firstDate,
    feeds: { [net.agency]: { through: dashedYmd(through) } },
    stops: net.stops,
    routes: net.routes,
    services,
    patterns,
  };
}

function fromPreviousNet(previous, agency) {
  if (!previous) return null;
  if (previous.calendars) return previous;
  const feed = previous.feeds?.[agency] ?? Object.values(previous.feeds ?? {})[0];
  const through = compactYmd(feed?.through);
  const calendars = {};
  (previous.services ?? []).forEach((bits, i) => {
    const added = [];
    for (let day = 0; day < bits.length; day++) {
      if (bits[day] === "1") added.push(addDaysYmd(previous.firstDate, day));
    }
    calendars[`svc:${i}`] = {
      days: "0000000",
      start: previous.firstDate,
      end: through || added.at(-1) || previous.firstDate,
      added,
      removed: [],
    };
  });
  return {
    agency,
    through,
    feedTripCount: tripCountOf(previous),
    stops: previous.stops ?? {},
    routes: previous.routes ?? {},
    calendars,
    patterns: (previous.patterns ?? []).map((pattern) => ({
      ...pattern,
      trips: pattern.trips.map((trip) => [`svc:${trip[0]}`, trip[1], trip[2], trip[3]]),
    })),
  };
}

function finalizeNet(net) {
  const patterns = [...net.patterns].sort((a, b) =>
    patternSortKey(a).localeCompare(patternSortKey(b)),
  );
  for (const pattern of patterns) {
    const order = pattern.profiles
      .map((profile, index) => ({ profile, index, key: profile.join(",") }))
      .sort((a, b) => a.key.localeCompare(b.key) || a.index - b.index);
    const remap = new Map(order.map((item, next) => [item.index, next]));
    pattern.profiles = order.map((item) => item.profile);
    for (const trip of pattern.trips) trip[2] = remap.get(trip[2]);
    pattern.trips.sort((a, b) => tripSortKey(a).localeCompare(tripSortKey(b)));
    if (pattern.noBoard?.length) pattern.noBoard.sort((a, b) => a - b);
    else delete pattern.noBoard;
    if (pattern.noExit?.length) pattern.noExit.sort((a, b) => a - b);
    else delete pattern.noExit;
  }
  return {
    agency: net.agency,
    through: net.through,
    feedTripCount: net.feedTripCount,
    stops: sortedObject(net.stops),
    routes: sortedObject(net.routes),
    calendars: sortedObject(net.calendars),
    patterns,
  };
}

function assertNet(net, previous) {
  const trips = tripCountOf(net);
  if (!trips) throw new Error(`${net.agency} planner net has no trips`);
  for (const [id, stop] of Object.entries(net.stops)) {
    if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lon)) {
      throw new Error(`${net.agency} stop ${id} has no location`);
    }
  }
  for (const pattern of net.patterns) {
    for (const profile of pattern.profiles) {
      if (profile.length !== pattern.stops.length) {
        throw new Error(`${net.agency} profile length does not match stops`);
      }
      for (let i = 1; i < profile.length; i++) {
        if (profile[i] < profile[i - 1]) {
          throw new Error(
            `${net.agency} profile runs backward on ${pattern.route} ${pattern.dir}`,
          );
        }
      }
    }
  }
  if (previous) {
    const currentDates = datesCovered(net.calendars);
    const before = (previous.patterns ?? []).reduce((n, pattern) => {
      const kept = pattern.trips.filter((trip) => {
        const cal = previous.calendars?.[trip[0]];
        if (!cal) return false;
        for (const ymd of serviceDates(cal)) {
          if (currentDates.has(ymd)) return true;
        }
        return false;
      });
      return n + kept.length;
    }, 0);
    const after = net.feedTripCount ?? trips;
    if (before > 0 && after < before * (1 - DROP_RATIO)) {
      throw new Error(
        `${net.agency} trip count fell from ${before} to ${after} (more than 30%)`,
      );
    }
  }
}

function agencyConfig(agencyId) {
  if (agencyId === "mta-nyct-sim") {
    return {
      agency: agencyId,
      stopId: (id) => {
        const digits = String(id).replace(/\D/g, "");
        return digits.length >= 4 ? digits : String(id);
      },
      routeId: (route) => route.route_short_name,
      includeRoute: (route) => String(route.route_short_name || "").startsWith("SIM"),
      modeForRoute: () => "bus",
      skipService: () => false,
      applyHomebound: true,
      inferDirection: (_trip, _rows) => null,
    };
  }
  if (agencyId === "nyc-dot-siferry") {
    return {
      agency: agencyId,
      stopId: (id) => `sif:${id}`,
      routeId: () => "sif:SIF",
      includeRoute: () => true,
      modeForRoute: () => "ferry",
      skipService: (serviceId) => serviceId === "threeboat",
      applyHomebound: false,
      inferDirection: (_trip, rows) => (rows[0]?.stop_id === "whitehall" ? "1" : "0"),
    };
  }
  if (agencyId === "nyc-ferry") {
    return {
      agency: agencyId,
      stopId: (id) => `nycf:${id}`,
      routeId: (route) => `nycf:${route.route_short_name || route.route_id}`,
      includeRoute: () => true,
      modeForRoute: (route) =>
        SHUTTLE_ROUTE_IDS.has(route.route_id) ||
        SHUTTLE_ROUTE_IDS.has(route.route_short_name)
          ? "shuttle"
          : "ferry",
      skipService: () => false,
      applyHomebound: false,
      inferDirection: (_trip, _rows) => null,
    };
  }
  throw new Error(`Unknown planner agency: ${agencyId}`);
}

function expandFrequencies(trip, rows, frequencies) {
  const freqs = frequencies.filter((f) => f.trip_id === trip.trip_id);
  if (!freqs.length) return [{ trip, rows, tripId: trip.trip_id }];
  const baseDep = gtfsTimeToWholeMinutes(rows[0].departure_time || rows[0].arrival_time);
  if (baseDep == null) return [];
  const out = [];
  for (const freq of freqs) {
    const start = gtfsTimeToWholeMinutes(freq.start_time);
    const end = gtfsTimeToWholeMinutes(freq.end_time);
    const headwayMin = Number(freq.headway_secs) / 60;
    if (start == null || end == null || !Number.isFinite(headwayMin) || headwayMin <= 0) {
      continue;
    }
    let i = 0;
    for (let t = start; t < end; t += headwayMin) {
      const shift = t - baseDep;
      const shifted = rows.map((row) => {
        const arr = gtfsTimeToWholeMinutes(row.arrival_time || row.departure_time);
        const dep = gtfsTimeToWholeMinutes(row.departure_time || row.arrival_time);
        return {
          ...row,
          arrival_time: minutesToGtfs(arr + shift),
          departure_time: minutesToGtfs(dep + shift),
        };
      });
      out.push({ trip, rows: shifted, tripId: `${trip.trip_id}#${i}` });
      i += 1;
    }
  }
  return out;
}

function minutesToGtfs(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

function collapseRepeatedTerminals(rows) {
  if (rows.length < 2) return rows;
  const first = rows[0].stop_id;
  const last = rows[rows.length - 1].stop_id;
  if (first !== last) return rows;
  const other = rows.find((r) => r.stop_id !== first);
  if (!other) return rows;
  return [rows[0], { ...rows[rows.length - 1], stop_id: other.stop_id }];
}

/**
 * @param {string} gtfsDir
 * @param {{ agency: string, previous?: RawNet | object | null, todayYmd?: string }} opts
 * @returns {RawNet}
 */
export function buildAgencyNet(gtfsDir, opts) {
  const root = findGtfsRoot(gtfsDir);
  if (!root) throw new Error(`No GTFS tables under ${gtfsDir}`);
  const cfg = agencyConfig(opts.agency);
  const routes = readTable(root, "routes.txt");
  const stops = readTable(root, "stops.txt");
  const trips = readTable(root, "trips.txt");
  const stopTimes = readTable(root, "stop_times.txt");
  const calendar = readTable(root, "calendar.txt", { optional: true });
  const calendarDates = readTable(root, "calendar_dates.txt", { optional: true });
  const frequencies = readTable(root, "frequencies.txt", { optional: true });

  const calendars = calendarsFromTables(calendar, calendarDates);
  const routeById = new Map(routes.map((r) => [r.route_id, r]));
  const stopById = new Map(stops.map((s) => [s.stop_id, s]));
  const routeOut = {};
  for (const route of routes) {
    if (!cfg.includeRoute(route)) continue;
    const routeId = cfg.routeId(route);
    routeOut[routeId] = {
      mode: cfg.modeForRoute(route),
      name: route.route_long_name || route.route_short_name || routeId,
      short: route.route_short_name || route.route_id,
      color: hexColor(route.route_color, "4c5661"),
      text: hexColor(route.route_text_color, "ffffff"),
    };
  }

  const timesByTrip = new Map();
  for (const row of stopTimes) {
    const list = timesByTrip.get(row.trip_id) ?? [];
    list.push(row);
    timesByTrip.set(row.trip_id, list);
  }
  for (const list of timesByTrip.values()) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  const stopOut = {};
  /** @type {Map<string, { pattern: any, profileKeys: Map<string, number> }>} */
  const patternMap = new Map();
  let feedTripCount = 0;

  for (const trip of trips) {
    const route = routeById.get(trip.route_id);
    if (!route || !cfg.includeRoute(route)) continue;
    if (cfg.skipService(trip.service_id)) continue;
    const cal = calendars[trip.service_id];
    if (!cal || serviceDates(cal).size === 0) continue;

    let rows = timesByTrip.get(trip.trip_id) ?? [];
    if (opts.agency === "nyc-dot-siferry") rows = collapseRepeatedTerminals(rows);
    if (rows.length < 2) {
      if (opts.agency === "nyc-dot-siferry") {
        throw new Error(`SI Ferry trip ${trip.trip_id} has fewer than two stops`);
      }
      continue;
    }
    const distinct = new Set(rows.map((r) => r.stop_id));
    if (opts.agency === "nyc-dot-siferry" && distinct.size < 2) {
      throw new Error(`SI Ferry trip ${trip.trip_id} has fewer than two different stops`);
    }

    const expanded = expandFrequencies(trip, rows, frequencies);
    for (const item of expanded) {
      const built = tripPattern(item, route, cfg, stopById, calendars);
      if (!built) continue;
      feedTripCount += 1;
      const routeId = cfg.routeId(route);
      const mode = cfg.modeForRoute(route);
      if (cfg.applyHomebound) applyHomeboundToTrip(built, stopById, cfg);
      for (const stopId of built.stops) {
        const raw = stopById.get(built.rawStopIds[built.stops.indexOf(stopId)]);
        const lat = Number(raw?.stop_lat);
        const lon = Number(raw?.stop_lon);
        if (!raw || !Number.isFinite(lat) || !Number.isFinite(lon)) {
          throw new Error(`${cfg.agency} stop ${stopId} has no location`);
        }
        const prev = stopOut[stopId];
        stopOut[stopId] = {
          name: raw.stop_name,
          lat,
          lon,
          mode: prev?.mode === "ferry" || mode === "ferry" ? "ferry" : mode,
        };
      }

      const key = [
        routeId,
        built.dir,
        built.stops.join("|"),
        built.noBoard.join(","),
        built.noExit.join(","),
      ].join("\t");
      let bucket = patternMap.get(key);
      if (!bucket) {
        bucket = {
          pattern: {
            route: routeId,
            dir: built.dir,
            sign: built.sign,
            stops: built.stops,
            profiles: [],
            trips: [],
            noBoard: built.noBoard,
            noExit: built.noExit,
          },
          profileKeys: new Map(),
          signs: new Map(),
        };
        patternMap.set(key, bucket);
      }
      bucket.signs.set(built.sign, (bucket.signs.get(built.sign) ?? 0) + 1);
      const profileKey = built.profile.join(",");
      let profileIndex = bucket.profileKeys.get(profileKey);
      if (profileIndex === undefined) {
        profileIndex = bucket.pattern.profiles.length;
        bucket.pattern.profiles.push(built.profile);
        bucket.profileKeys.set(profileKey, profileIndex);
      }
      bucket.pattern.trips.push([
        trip.service_id,
        built.start,
        profileIndex,
        item.tripId,
      ]);
    }
  }

  const patterns = [];
  for (const bucket of patternMap.values()) {
    let bestSign = bucket.pattern.sign;
    let bestN = -1;
    for (const [sign, n] of [...bucket.signs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (n > bestN) {
        bestSign = sign;
        bestN = n;
      }
    }
    bucket.pattern.sign = bestSign;
    patterns.push(bucket.pattern);
  }

  let net = finalizeNet({
    agency: cfg.agency,
    through: throughDate(calendars),
    feedTripCount,
    stops: stopOut,
    routes: routeOut,
    calendars,
    patterns,
  });

  const previous = fromPreviousNet(opts.previous ?? null, cfg.agency);
  assertNet(net, previous);
  if (previous && opts.agency === "mta-nyct-sim") {
    net = mergePreviousSimPeriod(net, previous, opts.todayYmd ?? nyTodayYmd());
    assertNet(net, null);
  }
  return toRawNet(net);
}

function tripPattern(item, route, cfg, stopById, calendars) {
  const rows = item.rows;
  const stops = [];
  const rawStopIds = [];
  const profile = [];
  const noBoard = [];
  const noExit = [];
  const start = gtfsTimeToWholeMinutes(rows[0].departure_time || rows[0].arrival_time);
  if (start == null) return null;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const raw = stopById.get(row.stop_id);
    if (!raw) throw new Error(`Unknown stop ${row.stop_id} on trip ${item.tripId}`);
    const arr = gtfsTimeToWholeMinutes(row.arrival_time || row.departure_time);
    const dep = gtfsTimeToWholeMinutes(row.departure_time || row.arrival_time);
    const minute = i === 0 ? dep : arr;
    if (minute == null) {
      throw new Error(`Trip ${item.tripId} has an unreadable time at ${row.stop_id}`);
    }
    stops.push(cfg.stopId(row.stop_id));
    rawStopIds.push(row.stop_id);
    profile.push(minute - start);
    if (row.pickup_type === "1") noBoard.push(i);
    if (row.drop_off_type === "1") noExit.push(i);
  }
  if (stops.length < 2) return null;

  const inferred = cfg.inferDirection(item.trip, rows);
  const dir = inferred ?? String(Number(item.trip.direction_id) || 0);
  const sign =
    String(item.trip.trip_headsign || "").trim() ||
    stopById.get(rows[rows.length - 1].stop_id)?.stop_name ||
    route.route_long_name ||
    "";
  void calendars;
  return { stops, rawStopIds, profile, noBoard, noExit, start, dir, sign };
}

function applyHomeboundToTrip(built, stopById, cfg) {
  const isIslandStop = (id) => {
    const rawId = built.rawStopIds[built.stops.indexOf(id)];
    const raw = stopById.get(rawId);
    const lat = Number(raw?.stop_lat);
    const lon = Number(raw?.stop_lon);
    return Number.isFinite(lat) && Number.isFinite(lon) && isOnStatenIsland(lat, lon);
  };
  const boardIds = built.stops.filter((_, i) => !built.noBoard.includes(i));
  const kept = new Set(
    dropHomeboundIslandPickups(boardIds, [{ stopIds: built.stops }], isIslandStop),
  );
  if (kept.size === boardIds.length) return;
  built.stops.forEach((id, i) => {
    if (boardIds.includes(id) && !kept.has(id) && !built.noBoard.includes(i)) {
      built.noBoard.push(i);
    }
  });
  void cfg;
}

function calendarKey(cal) {
  return JSON.stringify([cal.days, cal.start, cal.end, cal.added, cal.removed]);
}

function mergePreviousSimPeriod(current, previous, todayYmd) {
  if (!previous?.patterns?.length) return current;
  if (previous.through && previous.through < todayYmd) return current;

  const newDates = datesCovered(current.calendars);
  const keepServices = new Map();
  for (const [id, cal] of Object.entries(previous.calendars ?? {})) {
    const dates = [...serviceDates(cal)];
    if (dates.some((ymd) => !newDates.has(ymd))) keepServices.set(id, cal);
  }
  if (!keepServices.size) return current;

  const calendars = { ...current.calendars };
  const serviceRename = new Map();
  for (const [id, cal] of keepServices) {
    const existing = calendars[id];
    if (!existing) {
      calendars[id] = cal;
      serviceRename.set(id, id);
      continue;
    }
    if (calendarKey(existing) === calendarKey(cal)) {
      serviceRename.set(id, id);
      continue;
    }
    let renamed = `prev:${id}`;
    let n = 2;
    while (calendars[renamed]) {
      renamed = `prev${n}:${id}`;
      n += 1;
    }
    calendars[renamed] = cal;
    serviceRename.set(id, renamed);
  }

  const stops = { ...previous.stops, ...current.stops };
  const routes = { ...previous.routes, ...current.routes };
  const patterns = current.patterns.map((p) => ({
    ...p,
    profiles: p.profiles.map((pr) => [...pr]),
    trips: p.trips.map((t) => [...t]),
    noBoard: p.noBoard ? [...p.noBoard] : undefined,
    noExit: p.noExit ? [...p.noExit] : undefined,
  }));

  const patternIndex = new Map();
  patterns.forEach((p, i) => {
    patternIndex.set(
      [p.route, p.dir, p.stops.join("|"), (p.noBoard ?? []).join(","), (p.noExit ?? []).join(",")].join("\t"),
      i,
    );
  });

  for (const pattern of previous.patterns) {
    const keptTrips = pattern.trips.filter((trip) => keepServices.has(trip[0]));
    if (!keptTrips.length) continue;
    const key = [
      pattern.route,
      pattern.dir,
      pattern.stops.join("|"),
      (pattern.noBoard ?? []).join(","),
      (pattern.noExit ?? []).join(","),
    ].join("\t");
    let idx = patternIndex.get(key);
    if (idx === undefined) {
      idx = patterns.length;
      patterns.push({
        route: pattern.route,
        dir: pattern.dir,
        sign: pattern.sign,
        stops: [...pattern.stops],
        profiles: [],
        trips: [],
        noBoard: pattern.noBoard ? [...pattern.noBoard] : undefined,
        noExit: pattern.noExit ? [...pattern.noExit] : undefined,
      });
      patternIndex.set(key, idx);
    }
    const target = patterns[idx];
    const profileKeys = new Map(target.profiles.map((pr, i) => [pr.join(","), i]));
    for (const trip of keptTrips) {
      const profile = pattern.profiles[trip[2]];
      const profileKey = profile.join(",");
      let profileIndex = profileKeys.get(profileKey);
      if (profileIndex === undefined) {
        profileIndex = target.profiles.length;
        target.profiles.push([...profile]);
        profileKeys.set(profileKey, profileIndex);
      }
      target.trips.push([
        serviceRename.get(trip[0]) ?? trip[0],
        trip[1],
        profileIndex,
        trip[3],
      ]);
    }
  }

  return finalizeNet({
    agency: current.agency,
    through: throughDate(calendars),
    feedTripCount: current.feedTripCount,
    stops,
    routes,
    calendars,
    patterns,
  });
}

export function writeAgencyNetFile(gtfsDir, outPath, opts) {
  let previous = opts.previous ?? null;
  if (previous == null && existsSync(outPath)) {
    previous = JSON.parse(readFileSync(outPath, "utf8"));
  }
  const net = buildAgencyNet(gtfsDir, { ...opts, previous });
  mkdirSync(dirname(outPath), { recursive: true });
  const json = `${JSON.stringify(net)}\n`;
  writeFileSync(outPath, json);
  return { net, json };
}

export function readAgencyNet(root, agencyId) {
  const rel = NET_AGENCY_FILES[agencyId];
  return JSON.parse(readFileSync(join(root, rel), "utf8"));
}

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  if (i < 0) return undefined;
  return process.argv[i + 1];
}

function main() {
  const agency = argValue("--agency");
  const fromDir = argValue("--from-dir");
  if (!agency || !fromDir) {
    throw new Error("Usage: node scripts/net-patterns.mjs --agency <id> --from-dir <gtfs> [--out path]");
  }
  const outPath =
    argValue("--out") ?? join(import.meta.dirname, "..", NET_AGENCY_FILES[agency]);
  const { net, json } = writeAgencyNetFile(fromDir, outPath, { agency });
  const through = Object.values(net.feeds)[0]?.through ?? "";
  console.log(
    `Wrote ${outPath} (${(json.length / 1024).toFixed(1)} KiB) stops=${Object.keys(net.stops).length} routes=${Object.keys(net.routes).length} patterns=${net.patterns.length} trips=${tripCountOf(net)} through=${through}`,
  );
}

const isDirect =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
