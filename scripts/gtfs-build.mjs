#!/usr/bin/env node
/**
 * Downloads MTA Staten Island GTFS and emits compact schedule JSON for favorite routes.
 * SIM express routes live in gtfs_si.zip (not MTABC).
 */
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const GTFS_URL = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip";
const FAVORITE_ROUTES = [
  "SIM3",
  "SIM3C",
  "SIM31",
  "SIM33",
  "SIM33C",
  "SIM34",
  "SIM35",
];
const FAVORITE_STOPS = ["200535", "203614"];
const OUT_PATH = join(import.meta.dirname, "../src/data/gtfs-schedule.json");

function parseCsv(text) {
  const lines = text.trim().split("\n");
  const headers = lines[0].split(",").map((h) => h.replace(/^\ufeff/, "").trim());
  return lines.slice(1).map((line) => {
    const cols = line.split(",");
    const row = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? "").trim();
    });
    return row;
  });
}

function main() {
  const work = join(tmpdir(), `gtfs-si-${Date.now()}`);
  mkdirSync(work, { recursive: true });
  const zipPath = join(work, "gtfs_si.zip");
  execSync(`curl -fsSL -o "${zipPath}" "${GTFS_URL}"`, { stdio: "inherit" });
  execSync(`unzip -q -o "${zipPath}" -d "${work}/gtfs"`, { stdio: "inherit" });
  const gtfsDir = join(work, "gtfs");

  const routes = parseCsv(readFileSync(join(gtfsDir, "routes.txt"), "utf8"));
  const calendar = parseCsv(readFileSync(join(gtfsDir, "calendar.txt"), "utf8"));
  const calendarDates = parseCsv(
    readFileSync(join(gtfsDir, "calendar_dates.txt"), "utf8"),
  );
  const trips = parseCsv(readFileSync(join(gtfsDir, "trips.txt"), "utf8"));
  const stops = parseCsv(readFileSync(join(gtfsDir, "stops.txt"), "utf8"));

  const routeIdByShort = new Map();
  for (const r of routes) {
    if (FAVORITE_ROUTES.includes(r.route_short_name)) {
      routeIdByShort.set(r.route_short_name, r.route_id);
    }
  }

  const tripMeta = new Map();
  const tripIds = new Set();
  for (const t of trips) {
    const short = [...routeIdByShort.entries()].find(([, id]) => id === t.route_id)?.[0];
    if (!short) continue;
    tripIds.add(t.trip_id);
    tripMeta.set(t.trip_id, {
      routeShortName: short,
      serviceId: t.service_id,
      directionId: Number(t.direction_id) || 0,
    });
  }

  const tripBounds = new Map();
  const stopBounds = new Map();
  const stopTimesRaw = readFileSync(join(gtfsDir, "stop_times.txt"), "utf8");
  for (const line of stopTimesRaw.split("\n")) {
    if (!line || line.startsWith("trip_id")) continue;
    const cols = line.split(",");
    const trip_id = cols[0];
    const departure_time = cols[2];
    const stop_id = cols[3];
    if (!tripIds.has(trip_id)) continue;
    let bounds = tripBounds.get(trip_id);
    if (!bounds) {
      bounds = { first: departure_time, last: departure_time };
      tripBounds.set(trip_id, bounds);
    } else {
      if (departure_time < bounds.first) bounds.first = departure_time;
      if (departure_time > bounds.last) bounds.last = departure_time;
    }

    const stopDigits = stop_id.replace(/\D/g, "");
    const stopCode = stopDigits.length >= 5 ? stopDigits : stop_id;
    if (FAVORITE_STOPS.includes(stopCode)) {
      const meta = tripMeta.get(trip_id);
      if (!meta) continue;
      const key = `${meta.routeShortName}:${meta.serviceId}:${meta.directionId}:${stopCode}`;
      let stopBound = stopBounds.get(key);
      if (!stopBound) {
        stopBounds.set(key, { first: departure_time, last: departure_time });
      } else {
        if (departure_time < stopBound.first) stopBound.first = departure_time;
        if (departure_time > stopBound.last) stopBound.last = departure_time;
      }
    }
  }

  const windowsByRoute = {};
  for (const short of FAVORITE_ROUTES) {
    windowsByRoute[short] = {
      routeId: routeIdByShort.get(short) ?? short,
      windows: [],
    };
  }

  for (const [trip_id, bounds] of tripBounds) {
    const meta = tripMeta.get(trip_id);
    if (!meta) continue;
    const entry = windowsByRoute[meta.routeShortName];
    if (!entry) continue;
    let win = entry.windows.find(
      (w) => w.serviceId === meta.serviceId && w.directionId === meta.directionId,
    );
    if (!win) {
      win = {
        serviceId: meta.serviceId,
        directionId: meta.directionId,
        firstDeparture: bounds.first,
        lastDeparture: bounds.last,
      };
      entry.windows.push(win);
    } else {
      if (bounds.first < win.firstDeparture) win.firstDeparture = bounds.first;
      if (bounds.last > win.lastDeparture) win.lastDeparture = bounds.last;
    }
  }

  const stopFirstByStop = {};
  for (const stopId of FAVORITE_STOPS) {
    stopFirstByStop[stopId] = [];
    for (const [key, bounds] of stopBounds) {
      const [routeShort, serviceId, directionId, stopCode] = key.split(":");
      if (stopCode !== stopId) continue;
      let row = stopFirstByStop[stopId].find(
        (r) =>
          r.routeShortName === routeShort &&
          r.serviceId === serviceId &&
          Number(r.directionId) === Number(directionId),
      );
      if (!row) {
        stopFirstByStop[stopId].push({
          routeShortName: routeShort,
          serviceId,
          directionId: Number(directionId),
          firstDeparture: bounds.first,
          lastDeparture: bounds.last,
        });
      } else {
        if (bounds.first < row.firstDeparture) row.firstDeparture = bounds.first;
        if (bounds.last > row.lastDeparture) row.lastDeparture = bounds.last;
      }
    }
  }

  function normStopCode(stop_id) {
    const digits = stop_id.replace(/\D/g, "");
    return digits.length >= 4 ? digits : stop_id;
  }

  const stopIndex = {};
  for (const s of stops) {
    const code = normStopCode(s.stop_id);
    stopIndex[code] = {
      name: s.stop_name,
      lat: Number(s.stop_lat),
      lon: Number(s.stop_lon),
    };
  }

  const routeDirectionStops = {};
  for (const short of FAVORITE_ROUTES) {
    routeDirectionStops[short] = { 0: new Set(), 1: new Set() };
  }
  for (const line of stopTimesRaw.split("\n")) {
    if (!line || line.startsWith("trip_id")) continue;
    const cols = line.split(",");
    const trip_id = cols[0];
    const stop_id = cols[3];
    if (!tripIds.has(trip_id)) continue;
    const meta = tripMeta.get(trip_id);
    if (!meta) continue;
    const code = normStopCode(stop_id);
    if (!stopIndex[code]) continue;
    routeDirectionStops[meta.routeShortName][meta.directionId].add(code);
  }
  for (const short of FAVORITE_ROUTES) {
    for (const d of [0, 1]) {
      routeDirectionStops[short][d] = [...routeDirectionStops[short][d]].sort();
    }
  }

  const calendars = {};
  for (const c of calendar) {
    calendars[c.service_id] = {
      monday: c.monday === "1",
      tuesday: c.tuesday === "1",
      wednesday: c.wednesday === "1",
      thursday: c.thursday === "1",
      friday: c.friday === "1",
      saturday: c.saturday === "1",
      sunday: c.sunday === "1",
      startDate: c.start_date,
      endDate: c.end_date,
    };
  }

  const output = {
    builtAt: new Date().toISOString(),
    sourceUrl: GTFS_URL,
    feedStopCount: stops.length,
    calendars,
    calendarDates: calendarDates.map((row) => ({
      date: row.date,
      serviceId: row.service_id,
      exceptionType: Number(row.exception_type),
    })),
    routes: windowsByRoute,
    stopDepartures: stopFirstByStop,
    stops: stopIndex,
    routeDirectionStops,
  };

  mkdirSync(join(import.meta.dirname, "../src/data"), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(output));
  console.log(`Wrote ${OUT_PATH} (${(JSON.stringify(output).length / 1024).toFixed(1)} KiB)`);

  rmSync(work, { recursive: true, force: true });
}

main();