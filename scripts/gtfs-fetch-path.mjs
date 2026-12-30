#!/usr/bin/env node
/**
 * Download official PANYNJ PATH GTFS and write a compact schedule JSON.
 *
 * panynj.gov may 403 without a browser User-Agent. The zip has no shapes.txt;
 * route lines are station-to-station polylines. stop_times is large, so the
 * bundle stores station patterns plus per-trip time arrays instead of a
 * per-stop departure object list.
 *
 * Station collapse is feed-driven (parent_station, place_* rows, or stop name)
 * so a later Jersey City region can ingest the same PATH bundle as-is.
 *
 * Usage:
 *   node --experimental-strip-types scripts/gtfs-fetch-path.mjs
 *   node --experimental-strip-types scripts/gtfs-fetch-path.mjs --from-dir test/fixtures/path/gtfs
 */
import { execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { getAgency } from "../config/agencies.ts";
import { formatNamespacedStopId } from "../src/gtfs/agency-types.ts";
import { parseCsv } from "./gtfs-csv.mjs";

const AGENCY_ID = "path";
const FEED_URL = getAgency(AGENCY_ID).feedStaticUrl;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const OUT_PATH = join(import.meta.dirname, "../src/data/agencies/path-schedule.json");
const STRICT =
  process.env.PATH_REFRESH_STRICT === "1" || process.env.GTFS_REFRESH_STRICT === "1";

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  if (i < 0) return undefined;
  return process.argv[i + 1];
}

function findGtfsRoot(dir) {
  if (existsSync(join(dir, "stops.txt")) && existsSync(join(dir, "trips.txt"))) {
    return dir;
  }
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

function calendarFromRow(row) {
  return {
    monday: row.monday === "1",
    tuesday: row.tuesday === "1",
    wednesday: row.wednesday === "1",
    thursday: row.thursday === "1",
    friday: row.friday === "1",
    saturday: row.saturday === "1",
    sunday: row.sunday === "1",
    startDate: row.start_date,
    endDate: row.end_date,
  };
}

function roundCoord(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

function gtfsTimeToSeconds(time) {
  const [h, m, s] = String(time).split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

function shortCodeFromStationId(stationId) {
  if (stationId.startsWith("place_")) return stationId.slice("place_".length);
  return stationId;
}

/**
 * Collapse platforms to stations using parent_station, place_* rows, or name.
 * Returns station rows plus a map from every GTFS stop_id to a station local id.
 */
export function collapsePathStations(stops) {
  const byId = new Map(stops.map((s) => [s.stop_id, s]));
  const stationRows = stops.filter((s) => s.location_type === "1");
  const placeRows = stops.filter((s) => s.stop_id.startsWith("place_"));
  const parents = stationRows.length ? stationRows : placeRows;

  /** @type {Map<string, { localStopId: string, name: string, lat: number, lon: number, shortCode: string }>} */
  const stations = new Map();
  /** @type {Record<string, string>} */
  const stopToStation = {};

  if (parents.length) {
    for (const row of parents) {
      stations.set(row.stop_id, {
        localStopId: row.stop_id,
        name: row.stop_name,
        lat: roundCoord(row.stop_lat),
        lon: roundCoord(row.stop_lon),
        shortCode: shortCodeFromStationId(row.stop_id),
      });
      stopToStation[row.stop_id] = row.stop_id;
    }
  }

  const byName = new Map();
  for (const station of stations.values()) {
    byName.set(station.name, station.localStopId);
  }

  for (const row of stops) {
    if (stopToStation[row.stop_id]) continue;
    const parent = row.parent_station && byId.get(row.parent_station);
    if (parent && stations.has(parent.stop_id)) {
      stopToStation[row.stop_id] = parent.stop_id;
      continue;
    }
    const named = byName.get(row.stop_name);
    if (named) {
      stopToStation[row.stop_id] = named;
      continue;
    }
    if (row.location_type && row.location_type !== "0") continue;
    stations.set(row.stop_id, {
      localStopId: row.stop_id,
      name: row.stop_name,
      lat: roundCoord(row.stop_lat),
      lon: roundCoord(row.stop_lon),
      shortCode: shortCodeFromStationId(row.stop_id),
    });
    stopToStation[row.stop_id] = row.stop_id;
    byName.set(row.stop_name, row.stop_id);
  }

  return {
    stations: [...stations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    stopToStation,
  };
}

function patternKey(routeId, directionId, stationIds) {
  return `${routeId}|${directionId}|${stationIds.join(",")}`;
}

export function buildPathSchedule(gtfsDir, { builtAt = new Date().toISOString() } = {}) {
  const agency = readTable(gtfsDir, "agency.txt")[0];
  const routes = readTable(gtfsDir, "routes.txt");
  const stops = readTable(gtfsDir, "stops.txt");
  const trips = readTable(gtfsDir, "trips.txt");
  const stopTimes = readTable(gtfsDir, "stop_times.txt");
  const calendar = readTable(gtfsDir, "calendar.txt");
  const calendarDates = readTable(gtfsDir, "calendar_dates.txt", { optional: true });
  const feedInfo = readTable(gtfsDir, "feed_info.txt", { optional: true })[0];

  if (!routes.length) throw new Error("PATH GTFS has no routes");
  const { stations, stopToStation } = collapsePathStations(stops);
  if (stations.length < 2) throw new Error("PATH GTFS produced no stations");
  const stationById = new Map(stations.map((s) => [s.localStopId, s]));

  const timesByTrip = new Map();
  for (const row of stopTimes) {
    const list = timesByTrip.get(row.trip_id) ?? [];
    list.push(row);
    timesByTrip.set(row.trip_id, list);
  }
  for (const list of timesByTrip.values()) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  /** @type {Array<{ routeId: string, directionId: number, headsign: string, dest: string, stops: string[] }>} */
  const patterns = [];
  const patternIndex = new Map();
  /** @type {Record<string, Array<{ id: string, p: number, t: number[], arr: number, skip?: number[] }>>} */
  const tripsOut = {};

  for (const trip of trips) {
    const rows = timesByTrip.get(trip.trip_id);
    if (!rows || rows.length < 2) continue;
    const stationIds = [];
    const times = [];
    const skip = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const stationId = stopToStation[row.stop_id];
      if (!stationId || !stationById.has(stationId)) {
        throw new Error(`PATH stop ${row.stop_id} has no station mapping`);
      }
      stationIds.push(stationId);
      times.push(gtfsTimeToSeconds(row.departure_time));
      if (row.pickup_type === "1") skip.push(i);
    }
    const dest = stationIds[stationIds.length - 1];
    const destStation = stationById.get(dest);
    const directionId = Number(trip.direction_id);
    const key = patternKey(trip.route_id, Number.isFinite(directionId) ? directionId : 0, stationIds);
    let p = patternIndex.get(key);
    if (p === undefined) {
      p = patterns.length;
      patternIndex.set(key, p);
      patterns.push({
        routeId: trip.route_id,
        directionId: Number.isFinite(directionId) ? directionId : 0,
        headsign: destStation?.name ?? dest,
        dest,
        stops: stationIds,
      });
    }
    const serviceId = trip.service_id;
    tripsOut[serviceId] ??= [];
    const packed = {
      id: trip.trip_id,
      p,
      t: times,
      arr: gtfsTimeToSeconds(rows[rows.length - 1].arrival_time),
    };
    if (skip.length) packed.skip = skip;
    tripsOut[serviceId].push(packed);
  }

  for (const list of Object.values(tripsOut)) {
    list.sort((a, b) => a.t[0] - b.t[0] || a.id.localeCompare(b.id));
  }

  const wtc = stations.find((s) => s.shortCode === "WTC" || s.name === "World Trade Center");
  if (!wtc) throw new Error("PATH GTFS is missing World Trade Center");
  const tripCount = Object.values(tripsOut).reduce((n, list) => n + list.length, 0);
  if (tripCount < 2) throw new Error("PATH schedule produced no trips");

  const calendars = {};
  for (const row of calendar) {
    calendars[row.service_id] = calendarFromRow(row);
  }

  const aliases = {};
  for (const station of stations) {
    aliases[station.shortCode] = station.localStopId;
    aliases[station.localStopId] = station.localStopId;
  }
  for (const [stopId, stationId] of Object.entries(stopToStation)) {
    aliases[stopId] = stationId;
  }

  const lines = {};
  for (const route of routes) {
    let best = [];
    for (const pattern of patterns) {
      if (pattern.routeId !== route.route_id) continue;
      if (pattern.stops.length > best.length) best = pattern.stops;
    }
    lines[route.route_id] = best.map((id) => {
      const station = stationById.get(id);
      return [station.lat, station.lon];
    });
  }

  return {
    agencyId: AGENCY_ID,
    builtAt,
    sourceUrl: FEED_URL,
    feedVersion: feedInfo?.feed_version ?? null,
    feedStartDate: feedInfo?.feed_start_date ?? null,
    feedEndDate: feedInfo?.feed_end_date ?? null,
    timezone: agency?.agency_timezone || "America/New_York",
    fare: null,
    routes: routes.map((route) => ({
      routeId: route.route_id,
      shortName: route.route_short_name || route.route_id,
      longName: route.route_long_name,
      color: route.route_color || "000000",
      textColor: route.route_text_color || "FFFFFF",
      routeType: Number(route.route_type) || 1,
    })),
    stations: stations.map((station) => ({
      stopId: formatNamespacedStopId(AGENCY_ID, station.localStopId),
      localStopId: station.localStopId,
      shortCode: station.shortCode,
      name: station.name,
      lat: station.lat,
      lon: station.lon,
    })),
    aliases,
    patterns,
    lines,
    calendars,
    calendarDates: calendarDates.map((row) => ({
      date: row.date,
      serviceId: row.service_id,
      exceptionType: Number(row.exception_type),
    })),
    trips: tripsOut,
  };
}

function downloadAndExtract(work) {
  const zipPath = join(work, "path-gtfs.zip");
  execSync(
    `curl -fsSL -A ${JSON.stringify(USER_AGENT)} -o ${JSON.stringify(zipPath)} ${JSON.stringify(FEED_URL)}`,
    { stdio: "inherit" },
  );
  execSync(`unzip -q -o ${JSON.stringify(zipPath)} -d ${JSON.stringify(join(work, "gtfs"))}`, {
    stdio: "inherit",
  });
  const root = findGtfsRoot(join(work, "gtfs"));
  if (!root) throw new Error("Could not find GTFS tables in PATH zip");
  return root;
}

function main() {
  const fromDir = argValue("--from-dir");
  const outPath = argValue("--out") ?? OUT_PATH;
  mkdirSync(dirname(outPath), { recursive: true });

  let work = null;
  try {
    let gtfsDir = fromDir;
    if (!gtfsDir) {
      work = join(tmpdir(), `path-gtfs-${Date.now()}`);
      mkdirSync(work, { recursive: true });
      gtfsDir = downloadAndExtract(work);
    } else {
      const root = findGtfsRoot(fromDir);
      if (!root) throw new Error(`No GTFS tables under ${fromDir}`);
      gtfsDir = root;
    }
    const bundle = buildPathSchedule(gtfsDir);
    const json = JSON.stringify(bundle);
    writeFileSync(outPath, json);
    const tripCount = Object.values(bundle.trips).reduce((n, list) => n + list.length, 0);
    console.log(
      `Wrote ${outPath} (${(json.length / 1024).toFixed(1)} KiB) stations=${bundle.stations.length} routes=${bundle.routes.length} patterns=${bundle.patterns.length} trips=${tripCount}`,
    );
  } catch (err) {
    if (!STRICT && existsSync(OUT_PATH) && !fromDir) {
      console.warn(
        `PATH GTFS fetch failed; keeping committed ${OUT_PATH}:`,
        err instanceof Error ? err.message : err,
      );
      return;
    }
    throw err;
  } finally {
    if (work) rmSync(work, { recursive: true, force: true });
  }
}

const isDirect =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) {
  try {
    main();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
