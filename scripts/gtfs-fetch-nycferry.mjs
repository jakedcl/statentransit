#!/usr/bin/env node
/**
 * Download NYC Ferry GTFS and write a compact schedule JSON.
 *
 * The Connexionz zip is small (~60 KiB) and includes every NYC Ferry route.
 * St. George riders connect at Pier 11, Atlantic Ave, and Bay Ridge, so ingest
 * keeps the full feed rather than SG alone.
 *
 * Usage:
 *   node --experimental-strip-types scripts/gtfs-fetch-nycferry.mjs
 *   node --experimental-strip-types scripts/gtfs-fetch-nycferry.mjs --from-dir test/fixtures/nycferry/gtfs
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
import { writeAgencyNetFile } from "./net-patterns.mjs";

const AGENCY_ID = "nyc-ferry";
const FEED_URL = getAgency(AGENCY_ID).feedStaticUrl;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const OUT_PATH = join(
  import.meta.dirname,
  "../src/data/agencies/nyc-ferry-schedule.json",
);
const NET_PATH = join(import.meta.dirname, "../src/data/net/nyc-ferry.json");
const STRICT =
  process.env.NYCFERRY_REFRESH_STRICT === "1" ||
  process.env.GTFS_REFRESH_STRICT === "1";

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

function buildDepartures(trips, stopTimes) {
  const timesByTrip = new Map();
  for (const row of stopTimes) {
    const list = timesByTrip.get(row.trip_id) ?? [];
    list.push(row);
    timesByTrip.set(row.trip_id, list);
  }
  for (const list of timesByTrip.values()) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  /** @type {Record<string, Record<string, Array<{ t: string, tripId: string, arr: string, dest: string, routeId: string, headsign: string, directionId: number }>>>} */
  const departures = {};

  for (const trip of trips) {
    const stops = timesByTrip.get(trip.trip_id);
    if (!stops?.length) continue;
    const dest = stops[stops.length - 1].stop_id;
    const destArr = stops[stops.length - 1].arrival_time;
    const directionId = Number(trip.direction_id);
    for (let i = 0; i < stops.length - 1; i++) {
      const row = stops[i];
      if (row.pickup_type === "1") continue;
      const serviceId = trip.service_id;
      departures[serviceId] ??= {};
      departures[serviceId][row.stop_id] ??= [];
      departures[serviceId][row.stop_id].push({
        t: row.departure_time,
        tripId: trip.trip_id,
        arr: destArr,
        dest,
        routeId: trip.route_id,
        headsign: trip.trip_headsign || "",
        directionId: Number.isFinite(directionId) ? directionId : 0,
      });
    }
  }

  for (const byStop of Object.values(departures)) {
    for (const list of Object.values(byStop)) {
      list.sort((a, b) => a.t.localeCompare(b.t) || a.tripId.localeCompare(b.tripId));
    }
  }
  return departures;
}

export function buildNycFerrySchedule(gtfsDir, { builtAt = new Date().toISOString() } = {}) {
  const agency = readTable(gtfsDir, "agency.txt")[0];
  const routes = readTable(gtfsDir, "routes.txt");
  const stops = readTable(gtfsDir, "stops.txt");
  const trips = readTable(gtfsDir, "trips.txt");
  const stopTimes = readTable(gtfsDir, "stop_times.txt");
  const calendar = readTable(gtfsDir, "calendar.txt");
  const calendarDates = readTable(gtfsDir, "calendar_dates.txt", { optional: true });
  const shapes = readTable(gtfsDir, "shapes.txt", { optional: true });
  const feedInfo = readTable(gtfsDir, "feed_info.txt", { optional: true })[0];
  const fares = readTable(gtfsDir, "fare_attributes.txt", { optional: true });

  if (!routes.length) throw new Error("NYC Ferry GTFS has no routes");
  const sg = routes.find((r) => r.route_short_name === "SG" || r.route_id === "SG");
  if (!sg) throw new Error("NYC Ferry GTFS is missing the St. George (SG) route");

  const stopRows = stops.filter((s) => !s.location_type || s.location_type === "0");
  const terminals = stopRows.map((s) => ({
    stopId: formatNamespacedStopId(AGENCY_ID, s.stop_id),
    localStopId: s.stop_id,
    name: s.stop_name,
    lat: roundCoord(s.stop_lat),
    lon: roundCoord(s.stop_lon),
  }));
  if (!terminals.some((t) => t.localStopId === "137")) {
    throw new Error("NYC Ferry GTFS is missing St. George stop 137");
  }

  const shapeMap = {};
  for (const row of shapes) {
    const id = row.shape_id;
    shapeMap[id] ??= [];
    shapeMap[id].push({
      seq: Number(row.shape_pt_sequence),
      lat: roundCoord(row.shape_pt_lat),
      lon: roundCoord(row.shape_pt_lon),
    });
  }
  const shapesOut = {};
  for (const [id, pts] of Object.entries(shapeMap)) {
    pts.sort((a, b) => a.seq - b.seq);
    shapesOut[id] = pts.map((p) => [p.lat, p.lon]);
  }

  const shapeByRoute = {};
  for (const trip of trips) {
    if (!trip.shape_id || !shapesOut[trip.shape_id]) continue;
    const current = shapeByRoute[trip.route_id];
    if (!current || shapesOut[trip.shape_id].length > shapesOut[current].length) {
      shapeByRoute[trip.route_id] = trip.shape_id;
    }
  }

  const calendars = {};
  for (const row of calendar) {
    calendars[row.service_id] = calendarFromRow(row);
  }

  const departures = buildDepartures(trips, stopTimes);
  const sgDeps = Object.values(departures).reduce(
    (n, byStop) => n + (byStop["137"]?.length ?? 0),
    0,
  );
  if (sgDeps < 2) throw new Error("NYC Ferry schedule produced no St. George departures");

  return {
    agencyId: AGENCY_ID,
    builtAt,
    sourceUrl: FEED_URL,
    feedVersion: feedInfo?.feed_version ?? null,
    feedStartDate: feedInfo?.feed_start_date ?? null,
    feedEndDate: feedInfo?.feed_end_date ?? null,
    timezone: agency?.agency_timezone || "America/New_York",
    fare: fares[0]?.price ?? "5.00",
    routes: routes.map((route) => ({
      routeId: route.route_id,
      shortName: route.route_short_name || route.route_id,
      longName: route.route_long_name,
      color: route.route_color || "D0006F",
      textColor: route.route_text_color || "FFFFFF",
      routeType: Number(route.route_type) || 4,
    })),
    terminals,
    shapes: shapesOut,
    routeShapes: shapeByRoute,
    calendars,
    calendarDates: calendarDates.map((row) => ({
      date: row.date,
      serviceId: row.service_id,
      exceptionType: Number(row.exception_type),
    })),
    departures,
  };
}

function downloadAndExtract(work) {
  const zipPath = join(work, "nycferry-gtfs.zip");
  execSync(
    `curl -fsSL -A ${JSON.stringify(USER_AGENT)} -o ${JSON.stringify(zipPath)} ${JSON.stringify(FEED_URL)}`,
    { stdio: "inherit" },
  );
  execSync(`unzip -q -o ${JSON.stringify(zipPath)} -d ${JSON.stringify(join(work, "gtfs"))}`, {
    stdio: "inherit",
  });
  const root = findGtfsRoot(join(work, "gtfs"));
  if (!root) throw new Error("Could not find GTFS tables in NYC Ferry zip");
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
      work = join(tmpdir(), `nycferry-gtfs-${Date.now()}`);
      mkdirSync(work, { recursive: true });
      gtfsDir = downloadAndExtract(work);
    } else {
      const root = findGtfsRoot(fromDir);
      if (!root) throw new Error(`No GTFS tables under ${fromDir}`);
      gtfsDir = root;
    }
    const bundle = buildNycFerrySchedule(gtfsDir);
    const json = JSON.stringify(bundle);
    writeFileSync(outPath, json);
    console.log(
      `Wrote ${outPath} (${(json.length / 1024).toFixed(1)} KiB) stops=${bundle.terminals.length} routes=${bundle.routes.length} sg=${Object.values(bundle.departures).reduce((n, byStop) => n + (byStop["137"]?.length ?? 0), 0)}`,
    );
    const netOut =
      argValue("--net-out") ??
      (outPath === OUT_PATH ? NET_PATH : join(dirname(outPath), "nyc-ferry-net.json"));
    const plannerNet = writeAgencyNetFile(gtfsDir, netOut, {
      agency: "nyc-ferry",
    });
    console.log(
      `Wrote ${netOut} (${(plannerNet.json.length / 1024).toFixed(1)} KiB) patterns=${plannerNet.net.patterns.length}`,
    );
  } catch (err) {
    if (!STRICT && existsSync(OUT_PATH) && !fromDir) {
      console.warn(
        `NYC Ferry GTFS fetch failed; keeping committed ${OUT_PATH}:`,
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
