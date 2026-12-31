#!/usr/bin/env node
/**
 * Download NYC DOT Staten Island Ferry GTFS and write a compact schedule JSON.
 *
 * nyc.gov returns 403 without a browser User-Agent. Files may sit in a nested
 * folder inside the zip. Current feed (v18) uses explicit stop_times; if a
 * later zip adds frequencies.txt rows they are expanded into departures.
 *
 * Usage:
 *   node --experimental-strip-types scripts/gtfs-fetch-siferry.mjs
 *   node --experimental-strip-types scripts/gtfs-fetch-siferry.mjs --from-dir test/fixtures/siferry/gtfs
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

const AGENCY_ID = "nyc-dot-siferry";
const FEED_URL = getAgency(AGENCY_ID).feedStaticUrl;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const OUT_PATH = join(
  import.meta.dirname,
  "../src/data/agencies/nyc-dot-siferry-schedule.json",
);
const NET_PATH = join(import.meta.dirname, "../src/data/net/nyc-dot-siferry.json");
const STRICT =
  process.env.SIFERRY_REFRESH_STRICT === "1" ||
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

function parseGtfsTimeToSeconds(time) {
  const [h, m, s] = time.split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

function secondsToGtfsTime(total) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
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

function expandTripDepartures(trips, stopTimes, frequencies) {
  const timesByTrip = new Map();
  for (const row of stopTimes) {
    const list = timesByTrip.get(row.trip_id) ?? [];
    list.push(row);
    timesByTrip.set(row.trip_id, list);
  }
  for (const list of timesByTrip.values()) {
    list.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
  }

  const freqByTrip = new Map();
  for (const row of frequencies) {
    const list = freqByTrip.get(row.trip_id) ?? [];
    list.push(row);
    freqByTrip.set(row.trip_id, list);
  }

  /** @type {Record<string, Record<string, Array<{ t: string, tripId: string, arr: string, dest: string }>>>} */
  const departures = {};

  const pushDep = (serviceId, origin, dest, t, tripId, arr) => {
    departures[serviceId] ??= {};
    departures[serviceId][origin] ??= [];
    departures[serviceId][origin].push({ t, tripId, arr, dest });
  };

  for (const trip of trips) {
    const stops = timesByTrip.get(trip.trip_id);
    if (!stops?.length) continue;
    const origin = stops[0].stop_id;
    let dest = stops[stops.length - 1].stop_id;
    if (dest === origin) {
      dest = origin === "stgeorge" ? "whitehall" : origin === "whitehall" ? "stgeorge" : dest;
    }
    const baseDep = parseGtfsTimeToSeconds(stops[0].departure_time);
    const baseArr = parseGtfsTimeToSeconds(stops[stops.length - 1].arrival_time);
    const freqs = freqByTrip.get(trip.trip_id);
    if (freqs?.length) {
      for (const freq of freqs) {
        const start = parseGtfsTimeToSeconds(freq.start_time);
        const end = parseGtfsTimeToSeconds(freq.end_time);
        const headway = Number(freq.headway_secs);
        if (!Number.isFinite(headway) || headway <= 0) continue;
        let i = 0;
        for (let t = start; t < end; t += headway) {
          const shift = t - baseDep;
          pushDep(
            trip.service_id,
            origin,
            dest,
            secondsToGtfsTime(t),
            `${trip.trip_id}#${i}`,
            secondsToGtfsTime(baseArr + shift),
          );
          i += 1;
        }
      }
    } else {
      pushDep(
        trip.service_id,
        origin,
        dest,
        stops[0].departure_time,
        trip.trip_id,
        stops[stops.length - 1].arrival_time,
      );
    }
  }

  for (const byStop of Object.values(departures)) {
    for (const list of Object.values(byStop)) {
      list.sort((a, b) => a.t.localeCompare(b.t) || a.tripId.localeCompare(b.tripId));
    }
  }
  return departures;
}

export function buildSiferrySchedule(gtfsDir, { builtAt = new Date().toISOString() } = {}) {
  const agency = readTable(gtfsDir, "agency.txt")[0];
  const routes = readTable(gtfsDir, "routes.txt");
  const stops = readTable(gtfsDir, "stops.txt");
  const trips = readTable(gtfsDir, "trips.txt");
  const stopTimes = readTable(gtfsDir, "stop_times.txt");
  const calendar = readTable(gtfsDir, "calendar.txt");
  const calendarDates = readTable(gtfsDir, "calendar_dates.txt", { optional: true });
  const frequencies = readTable(gtfsDir, "frequencies.txt", { optional: true });
  const shapes = readTable(gtfsDir, "shapes.txt", { optional: true });
  const feedInfo = readTable(gtfsDir, "feed_info.txt", { optional: true })[0];

  const route = routes.find((r) => r.route_id === "SIF") ?? routes[0];
  if (!route) throw new Error("SI Ferry GTFS has no routes");

  const terminals = stops
    .filter((s) => !s.location_type || s.location_type === "0")
    .map((s) => ({
      stopId: formatNamespacedStopId(AGENCY_ID, s.stop_id),
      localStopId: s.stop_id,
      name: s.stop_name,
      lat: Number(s.stop_lat),
      lon: Number(s.stop_lon),
    }));
  if (terminals.length < 2) {
    throw new Error(`Expected ferry terminals, got ${terminals.length}`);
  }

  const destByOrigin = {};
  const stopIds = terminals.map((t) => t.localStopId);
  for (const trip of trips) {
    const rows = stopTimes
      .filter((st) => st.trip_id === trip.trip_id)
      .sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    if (rows.length < 2) continue;
    const origin = rows[0].stop_id;
    let dest = rows[rows.length - 1].stop_id;
    // Some threeboat rows list the origin twice; SI Ferry only has two terminals.
    if (dest === origin) {
      dest = stopIds.find((id) => id !== origin) ?? dest;
    }
    destByOrigin[origin] = dest;
  }
  for (const terminal of terminals) {
    const destLocal = destByOrigin[terminal.localStopId];
    terminal.destinationStopId = destLocal
      ? formatNamespacedStopId(AGENCY_ID, destLocal)
      : null;
  }

  const shapeMap = {};
  for (const row of shapes) {
    const id = row.shape_id;
    shapeMap[id] ??= [];
    shapeMap[id].push({
      seq: Number(row.shape_pt_sequence),
      lat: Number(row.shape_pt_lat),
      lon: Number(row.shape_pt_lon),
    });
  }
  const shapesOut = {};
  for (const [id, pts] of Object.entries(shapeMap)) {
    pts.sort((a, b) => a.seq - b.seq);
    shapesOut[id] = pts.map((p) => [p.lat, p.lon]);
  }

  const calendars = {};
  for (const row of calendar) {
    calendars[row.service_id] = calendarFromRow(row);
  }

  const departures = expandTripDepartures(trips, stopTimes, frequencies);
  const tripCount = Object.values(departures).reduce(
    (n, byStop) => n + Object.values(byStop).reduce((m, list) => m + list.length, 0),
    0,
  );
  if (tripCount < 2) throw new Error("SI Ferry schedule produced no departures");

  return {
    agencyId: AGENCY_ID,
    builtAt,
    sourceUrl: FEED_URL,
    feedVersion: feedInfo?.feed_version ?? null,
    feedStartDate: feedInfo?.feed_start_date ?? null,
    feedEndDate: feedInfo?.feed_end_date ?? null,
    timezone: agency?.agency_timezone || "America/New_York",
    route: {
      routeId: route.route_id,
      shortName: route.route_short_name || "SIF",
      longName: route.route_long_name,
      color: route.route_color || "FF8330",
      textColor: route.route_text_color || "000000",
    },
    terminals,
    shapes: shapesOut,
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
  const zipPath = join(work, "siferry-gtfs.zip");
  execSync(
    `curl -fsSL -A ${JSON.stringify(USER_AGENT)} -o ${JSON.stringify(zipPath)} ${JSON.stringify(FEED_URL)}`,
    { stdio: "inherit" },
  );
  execSync(`unzip -q -o ${JSON.stringify(zipPath)} -d ${JSON.stringify(join(work, "gtfs"))}`, {
    stdio: "inherit",
  });
  const root = findGtfsRoot(join(work, "gtfs"));
  if (!root) throw new Error("Could not find GTFS tables in SI Ferry zip");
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
      work = join(tmpdir(), `siferry-gtfs-${Date.now()}`);
      mkdirSync(work, { recursive: true });
      gtfsDir = downloadAndExtract(work);
    } else {
      const root = findGtfsRoot(fromDir);
      if (!root) throw new Error(`No GTFS tables under ${fromDir}`);
      gtfsDir = root;
    }
    const bundle = buildSiferrySchedule(gtfsDir);
    const json = JSON.stringify(bundle);
    writeFileSync(outPath, json);
    console.log(
      `Wrote ${outPath} (${(json.length / 1024).toFixed(1)} KiB) terminals=${bundle.terminals.length} services=${Object.keys(bundle.departures).join(",")}`,
    );
    const netOut =
      argValue("--net-out") ??
      (outPath === OUT_PATH ? NET_PATH : join(dirname(outPath), "nyc-dot-siferry-net.json"));
    const plannerNet = writeAgencyNetFile(gtfsDir, netOut, {
      agency: "nyc-dot-siferry",
    });
    console.log(
      `Wrote ${netOut} (${(plannerNet.json.length / 1024).toFixed(1)} KiB) patterns=${plannerNet.net.patterns.length}`,
    );
  } catch (err) {
    if (!STRICT && existsSync(OUT_PATH) && !fromDir) {
      console.warn(
        `SI Ferry GTFS fetch failed; keeping committed ${OUT_PATH}:`,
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
