#!/usr/bin/env node
/**
 * Downloads MTA Staten Island GTFS and emits compact schedule JSON for all SIM routes.
 * SIM express routes live in gtfs_si.zip (not MTABC).
 */
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyMtaShapes, resolveMtaSnapshot } from "./mta-route-shapes.mjs";
import {
  borrowExpressXRouteShapes,
  enrichBestShapeByRouteDir,
} from "./gtfs-network-shapes.mjs";
import { finalizeShapeCoords } from "./shape-geometry.mjs";
import { buildTimetable } from "./gtfs-timetable.mjs";
import {
  buildComboServiceFlags,
  comboAllowsDropoff,
  comboAllowsPickup,
  dropHomeboundIslandPickups,
  filterStopsForDropoff,
  filterStopsForPickup,
} from "./gtfs-stop-service.mjs";
import { isOnStatenIsland } from "../config/borough.ts";
import { DEFAULT_AGENCY_ID, getAgency } from "../config/agencies.ts";
import { mergeGtfsPeriods, nyYmd } from "./gtfs-period-merge.mjs";
import { writeAgencyNetFile } from "./net-patterns.mjs";

const GTFS_URL = "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_si.zip";
/** Commute-anchor stops for first/last departure windows in stopDepartures. */
const FAVORITE_STOPS = ["200535", "203614"];
const OUT_PATH = join(import.meta.dirname, "../src/data/gtfs-schedule.json");
const NETWORK_MAP_PATH = join(import.meta.dirname, "../src/data/gtfs-network-map.json");
/** Per-stop SIM timetable (separate file; format documented in gtfs-timetable.mjs). */
const TIMETABLE_PATH = join(import.meta.dirname, "../src/data/gtfs-timetable.json");
const NET_PATH = join(import.meta.dirname, "../src/data/net/mta-nyct-sim.json");
/** Must match config/network-map.ts NETWORK_MAP_ROUTE_PREFIX (from agency registry). */
const NETWORK_MAP_ROUTE_PREFIX = getAgency(DEFAULT_AGENCY_ID).routeShortPrefix;

/** Keep point strings compact for mobile payloads. */
function roundCoord(n) {
  return Math.round(Number(n) * 1e4) / 1e4;
}

function simplifyPolyline(points, { minStep = 0.00022, maxPoints = 160 } = {}) {
  if (!points.length) return [];
  const out = [];
  let last = null;
  for (const p of points) {
    const lat = roundCoord(Array.isArray(p) ? p[0] : p.lat);
    const lon = roundCoord(Array.isArray(p) ? p[1] : p.lon);
    if (
      !last ||
      Math.abs(lat - last.lat) > minStep ||
      Math.abs(lon - last.lon) > minStep
    ) {
      out.push([lat, lon]);
      last = { lat, lon };
    }
  }
  if (out.length <= maxPoints) return out;
  const stride = Math.ceil(out.length / maxPoints);
  return out.filter((_, i) => i % stride === 0 || i === out.length - 1);
}

function shapeHash(coords) {
  return createHash("sha1")
    .update(coords.map((c) => `${c[0]},${c[1]}`).join("|"))
    .digest("hex")
    .slice(0, 10);
}



function nearestShapeIndex(shape, lat, lon, from = 0) {
  let best = from;
  let bestD = Infinity;
  for (let i = from; i < shape.length; i++) {
    const d =
      (shape[i][0] - lat) ** 2 + (shape[i][1] - lon) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Keep only the in-service portion between first pickup and last drop-off. */
function trimShapeToService(
  shape,
  orderedStopIds,
  stopIndex,
  allowsPickupAtStop,
  allowsDropoffAtStop,
) {
  if (!shape.length || !orderedStopIds.length) return shape;
  let firstStopId = null;
  for (const id of orderedStopIds) {
    if (allowsPickupAtStop(id)) {
      firstStopId = id;
      break;
    }
  }
  let lastStopId = null;
  for (let i = orderedStopIds.length - 1; i >= 0; i--) {
    const id = orderedStopIds[i];
    if (allowsDropoffAtStop(id)) {
      lastStopId = id;
      break;
    }
  }
  if (!firstStopId || !lastStopId) return shape;
  const startStop = orderedStopIds.indexOf(firstStopId);
  const endStop = orderedStopIds.lastIndexOf(lastStopId);
  if (startStop < 0 || endStop < startStop) return shape;
  // Walk stops in order and snap each to a later point on the shape so a
  // looped GTFS shape cannot pull the last drop-off back onto a later pass.
  let cursor = 0;
  let start = 0;
  let end = 0;
  let started = false;
  for (let s = startStop; s <= endStop; s++) {
    const meta = stopIndex[orderedStopIds[s]];
    if (!meta) continue;
    const i = nearestShapeIndex(shape, meta.lat, meta.lon, cursor);
    if (!started) {
      start = i;
      started = true;
    }
    end = i;
    cursor = i;
  }
  if (!started || end - start < 1) return shape;
  return shape.slice(start, end + 1);
}


/** RFC-style CSV rows (handles quoted fields and commas in stop names). */
function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.replace(/^\ufeff/, "").trim());
  return lines.slice(1).filter(Boolean).map((line) => {
    const cols = parseCsvLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? "").trim();
    });
    return row;
  });
}

function readJsonIfPresent(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function readPreviousGtfsArtifacts() {
  return {
    schedule: readJsonIfPresent(OUT_PATH),
    timetable: readJsonIfPresent(TIMETABLE_PATH),
    networkMap: readJsonIfPresent(NETWORK_MAP_PATH),
  };
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function normStopCode(stop_id) {
  const digits = String(stop_id).replace(/\D/g, "");
  return digits.length >= 4 ? digits : String(stop_id);
}

function patternKey(stopIds) {
  return createHash("sha1").update(stopIds.join("|")).digest("hex").slice(0, 10);
}

async function main() {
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
  const stopTimes = parseCsv(readFileSync(join(gtfsDir, "stop_times.txt"), "utf8"));
  let shapes = [];
  try {
    shapes = parseCsv(readFileSync(join(gtfsDir, "shapes.txt"), "utf8"));
  } catch {
    console.warn("shapes.txt missing — network map polylines will be empty");
  }

  const scheduleRouteShorts = routes
    .map((r) => r.route_short_name)
    .filter((short) => short.startsWith(NETWORK_MAP_ROUTE_PREFIX))
    .sort();

  const routeIdByShort = new Map();
  for (const r of routes) {
    if (scheduleRouteShorts.includes(r.route_short_name)) {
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
      tripHeadsign: String(t.trip_headsign || "").trim(),
    });
  }

  const stopsByTrip = new Map();
  for (const row of stopTimes) {
    if (!tripIds.has(row.trip_id)) continue;
    const seq = Number(row.stop_sequence) || 0;
    const code = normStopCode(row.stop_id);
    let list = stopsByTrip.get(row.trip_id);
    if (!list) {
      list = [];
      stopsByTrip.set(row.trip_id, list);
    }
    list.push({ seq, code });
  }
  for (const [, list] of stopsByTrip) {
    list.sort((a, b) => a.seq - b.seq);
  }

  const { pickupByCombo, dropoffByCombo } = buildComboServiceFlags(
    stopTimes,
    tripIds,
    tripMeta,
    normStopCode,
  );

  const tripBounds = new Map();
  const stopBounds = new Map();
  for (const row of stopTimes) {
    const trip_id = row.trip_id;
    if (!tripIds.has(trip_id)) continue;
    const departure_time = row.departure_time;
    const stop_id = row.stop_id;
    let bounds = tripBounds.get(trip_id);
    if (!bounds) {
      bounds = { first: departure_time, last: departure_time };
      tripBounds.set(trip_id, bounds);
    } else {
      if (departure_time < bounds.first) bounds.first = departure_time;
      if (departure_time > bounds.last) bounds.last = departure_time;
    }

    const stopCode = normStopCode(stop_id);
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
  for (const short of scheduleRouteShorts) {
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

  const stopIndex = {};
  for (const s of stops) {
    const code = normStopCode(s.stop_id);
    stopIndex[code] = {
      name: s.stop_name,
      lat: Number(s.stop_lat),
      lon: Number(s.stop_lon),
    };
  }

  const routeDirectionPatterns = {};
  for (const short of scheduleRouteShorts) {
    routeDirectionPatterns[short] = { 0: new Map(), 1: new Map() };
  }

  for (const [trip_id, seqRows] of stopsByTrip) {
    const meta = tripMeta.get(trip_id);
    if (!meta) continue;
    const stopIds = [];
    for (const row of seqRows) {
      if (!stopIndex[row.code]) continue;
      if (stopIds.at(-1) === row.code) continue;
      stopIds.push(row.code);
    }
    if (stopIds.length < 2) continue;
    const key = patternKey(stopIds);
    const bucket = routeDirectionPatterns[meta.routeShortName][meta.directionId];
  const existing = bucket.get(key);
    if (!existing || stopIds.length > existing.stopIds.length) {
      bucket.set(key, { patternId: key, stopIds });
    }
  }

  const routeDirectionStops = {};
  const patternsOut = {};
  for (const short of scheduleRouteShorts) {
    routeDirectionStops[short] = { 0: [], 1: [] };
    patternsOut[short] = { 0: [], 1: [] };
    for (const d of [0, 1]) {
      const patterns = [...routeDirectionPatterns[short][d].values()].sort(
        (a, b) => b.stopIds.length - a.stopIds.length,
      );
      patternsOut[short][d] = patterns.map((p) => ({
        patternId: p.patternId,
        stopIds: p.stopIds,
      }));
      const seen = new Set();
      const union = [];
      for (const p of patterns) {
        for (const id of p.stopIds) {
          if (!seen.has(id)) {
            seen.add(id);
            union.push(id);
          }
        }
      }
      routeDirectionStops[short][d] = union;
    }
  }

  const isIslandStop = (id) => {
    const stop = stopIndex[id];
    return Boolean(stop) && isOnStatenIsland(stop.lat, stop.lon);
  };
  const routeDirectionBoardStops = {};
  const routeDirectionAlightStops = {};
  for (const short of scheduleRouteShorts) {
    routeDirectionBoardStops[short] = { 0: [], 1: [] };
    routeDirectionAlightStops[short] = { 0: [], 1: [] };
    for (const d of [0, 1]) {
      routeDirectionBoardStops[short][d] = dropHomeboundIslandPickups(
        filterStopsForPickup(
          pickupByCombo,
          routeDirectionStops[short][d],
          short,
          d,
        ),
        patternsOut[short][d],
        isIslandStop,
      );
      routeDirectionAlightStops[short][d] = filterStopsForDropoff(
        dropoffByCombo,
        routeDirectionStops[short][d],
        short,
        d,
      );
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
    routeDirectionBoardStops,
    routeDirectionAlightStops,
    routeDirectionPatterns: patternsOut,
  };

  const networkRouteShorts = routes
    .map((r) => r.route_short_name)
    .filter((short) => short.startsWith(NETWORK_MAP_ROUTE_PREFIX))
    .sort();

  const networkRouteIdByShort = new Map();
  for (const r of routes) {
    if (networkRouteShorts.includes(r.route_short_name)) {
      networkRouteIdByShort.set(r.route_short_name, r.route_id);
    }
  }

  const networkTripMeta = new Map();
  const networkTripIds = new Set();
  for (const t of trips) {
    const short = [...networkRouteIdByShort.entries()].find(
      ([, id]) => id === t.route_id,
    )?.[0];
    if (!short) continue;
    networkTripIds.add(t.trip_id);
    networkTripMeta.set(t.trip_id, {
      routeShortName: short,
      directionId: Number(t.direction_id) || 0,
    });
  }

  const networkStopsByTrip = new Map();
  for (const row of stopTimes) {
    if (!networkTripIds.has(row.trip_id)) continue;
    const seq = Number(row.stop_sequence) || 0;
    const code = normStopCode(row.stop_id);
    let list = networkStopsByTrip.get(row.trip_id);
    if (!list) {
      list = [];
      networkStopsByTrip.set(row.trip_id, list);
    }
    list.push({ seq, code });
  }
  for (const [, list] of networkStopsByTrip) {
    list.sort((a, b) => a.seq - b.seq);
  }

  const networkRouteDirectionPatterns = {};
  for (const short of networkRouteShorts) {
    networkRouteDirectionPatterns[short] = { 0: new Map(), 1: new Map() };
  }

  for (const [trip_id, seqRows] of networkStopsByTrip) {
    const meta = networkTripMeta.get(trip_id);
    if (!meta) continue;
    const stopIds = [];
    for (const row of seqRows) {
      if (!stopIndex[row.code]) continue;
      if (stopIds.at(-1) === row.code) continue;
      stopIds.push(row.code);
    }
    if (stopIds.length < 2) continue;
    const key = patternKey(stopIds);
    const bucket =
      networkRouteDirectionPatterns[meta.routeShortName][meta.directionId];
    const existing = bucket.get(key);
    if (!existing || stopIds.length > existing.stopIds.length) {
      bucket.set(key, { stopIds });
    }
  }

  const networkRouteDirectionStops = {};
  for (const short of networkRouteShorts) {
    networkRouteDirectionStops[short] = { 0: [], 1: [] };
    for (const d of [0, 1]) {
      const patterns = [...networkRouteDirectionPatterns[short][d].values()].sort(
        (a, b) => b.stopIds.length - a.stopIds.length,
      );
      const seen = new Set();
      const union = [];
      for (const p of patterns) {
        for (const id of p.stopIds) {
          if (!seen.has(id)) {
            seen.add(id);
            union.push(id);
          }
        }
      }
      networkRouteDirectionStops[short][d] = union;
    }
  }

  const shapesById = new Map();
  for (const row of shapes) {
    const id = row.shape_id;
    if (!id) continue;
    let list = shapesById.get(id);
    if (!list) {
      list = [];
      shapesById.set(id, list);
    }
    list.push({
      seq: Number(row.shape_pt_sequence) || 0,
      lat: Number(row.shape_pt_lat),
      lon: Number(row.shape_pt_lon),
    });
  }
  for (const [, list] of shapesById) {
    list.sort((a, b) => a.seq - b.seq);
  }

  const shapeVotesByRouteDir = new Map();
  for (const t of trips) {
    const short = [...networkRouteIdByShort.entries()].find(
      ([, id]) => id === t.route_id,
    )?.[0];
    if (!short || !t.shape_id) continue;
    const dir = Number(t.direction_id) || 0;
    const key = `${short}:${dir}`;
    let byShape = shapeVotesByRouteDir.get(key);
    if (!byShape) {
      byShape = new Map();
      shapeVotesByRouteDir.set(key, byShape);
    }
    const prev = byShape.get(t.shape_id) ?? {
      trips: 0,
      len: shapesById.get(t.shape_id)?.length ?? 0,
    };
    prev.trips += 1;
    byShape.set(t.shape_id, prev);
  }
  const bestShapeByRouteDir = new Map();
  for (const [key, byShape] of shapeVotesByRouteDir) {
    let best = null;
    for (const [shapeId, e] of byShape) {
      if (
        !best ||
        e.trips > best.trips ||
        (e.trips === best.trips && e.len > best.len)
      ) {
        best = { shapeId, trips: e.trips, len: e.len };
      }
    }
    if (best) bestShapeByRouteDir.set(key, best);
  }
  enrichBestShapeByRouteDir(bestShapeByRouteDir, shapesById, networkRouteShorts);

  const shapeCatalog = {};
  const shapeCatalogRaw = {};
  const stopCatalog = {};
  const networkRoutes = {};

  for (const short of networkRouteShorts) {
    const directions = [];
    for (const directionId of [0, 1]) {
      const pick = bestShapeByRouteDir.get(`${short}:${directionId}`);
      const raw = pick ? (shapesById.get(pick.shapeId) ?? []) : [];
      const stopIds = networkRouteDirectionStops[short]?.[directionId] ?? [];
      const servicePoints = simplifyPolyline(raw, {
        minStep: 0.00028,
        maxPoints: 200,
      });
      const allowsPickupAt = (id) =>
        routeDirectionBoardStops[short]?.[directionId]?.includes(id) ??
        comboAllowsPickup(pickupByCombo, id, short, directionId);
      const allowsDropoffAt = (id) =>
        comboAllowsDropoff(dropoffByCombo, id, short, directionId);
      const trimmed = trimShapeToService(
        servicePoints,
        stopIds,
        stopIndex,
        allowsPickupAt,
        allowsDropoffAt,
      ).map((c) => [roundCoord(c[0]), roundCoord(c[1])]);
      const simplified = simplifyPolyline(trimmed, {
        minStep: 0.0002,
        maxPoints: 320,
      });
      let shapeRef = null;
      if (simplified.length >= 2) {
        shapeRef = shapeHash(simplified);
        if (!shapeCatalogRaw[shapeRef]) {
          const reference = finalizeShapeCoords(simplified, roundCoord, 150);
          shapeCatalogRaw[shapeRef] = reference;
          shapeCatalog[shapeRef] = reference;
        }
      }
      for (const id of stopIds) {
        if (stopCatalog[id]) continue;
        const meta = stopIndex[id];
        if (meta) {
          const dropOffOnly = !allowsPickupAt(id);
          stopCatalog[id] = dropOffOnly
            ? [meta.name, roundCoord(meta.lat), roundCoord(meta.lon), 1]
            : [meta.name, roundCoord(meta.lat), roundCoord(meta.lon)];
        }
      }
      if (shapeRef || stopIds.length) {
        directions.push({ directionId, shapeRef, stopIds });
      }
    }
    if (directions.length) networkRoutes[short] = { directions };
  }
  for (const line of borrowExpressXRouteShapes(networkRoutes, networkRouteShorts)) {
    console.log(`GTFS shapes fallback: ${line} (no trips in feed)`);
  }

  const snapshot = await resolveMtaSnapshot({
    offline: process.env.GTFS_MTA_SHAPES_OFFLINE === "1",
    requireFresh: process.env.GTFS_REFRESH_STRICT === "1",
  });
  const { networkMap, report } = applyMtaShapes(
    {
      builtAt: new Date().toISOString(),
      sourceUrl: GTFS_URL,
      routeCount: Object.keys(networkRoutes).length,
      shapes: shapeCatalog,
      shapesRaw: shapeCatalogRaw,
      stops: stopCatalog,
      routes: networkRoutes,
    },
    snapshot,
  );
  for (const f of report.gtfsShapeFallback) {
    console.log(`GTFS shapes fallback: ${f.route}:${f.directionId} (${f.reason})`);
  }
  for (const u of report.unmatched) {
    console.warn(`MTA geometry unmatched ${u.route}:${u.directionId} (${u.reason}); using GTFS shape`);
  }

  mkdirSync(join(import.meta.dirname, "../src/data"), { recursive: true });
  // scheduleRouteShorts uses the same "SIM" prefix as config/scope.ts isInRouteScope.
  const timetable = buildTimetable({
    routeShorts: scheduleRouteShorts,
    tripMeta,
    stopTimes,
    calendar,
    calendarDates,
    normStopCode,
    builtAt: output.builtAt,
  });

  const previous = readPreviousGtfsArtifacts();
  const merged = mergeGtfsPeriods({
    previousSchedule: previous.schedule,
    previousTimetable: previous.timetable,
    previousNetworkMap: previous.networkMap,
    nextSchedule: output,
    nextTimetable: timetable,
    nextNetworkMap: networkMap,
    todayYmd: nyYmd(),
  });
  if (merged.keptPrevious) {
    console.log(
      `Kept previous SIM period through ${merged.lastOldYmd}; new feed starts after that`,
    );
  }

  writeFileSync(OUT_PATH, JSON.stringify(merged.schedule));
  console.log(
    `Wrote ${OUT_PATH} (${(JSON.stringify(merged.schedule).length / 1024).toFixed(1)} KiB)`,
  );
  const timetableJson = JSON.stringify(merged.timetable);
  writeFileSync(TIMETABLE_PATH, timetableJson);
  console.log(
    `Wrote ${TIMETABLE_PATH} (${(timetableJson.length / 1024).toFixed(1)} KiB) stops=${Object.keys(merged.timetable.t).length}`,
  );
  writeFileSync(NETWORK_MAP_PATH, JSON.stringify(merged.networkMap));
  console.log(
    `Wrote ${NETWORK_MAP_PATH} (${(JSON.stringify(merged.networkMap).length / 1024).toFixed(1)} KiB) geometry=${merged.networkMap.geometry?.source}`,
  );
  const plannerNet = writeAgencyNetFile(gtfsDir, NET_PATH, { agency: "mta-nyct-sim" });
  console.log(
    `Wrote ${NET_PATH} (${(plannerNet.json.length / 1024).toFixed(1)} KiB) patterns=${plannerNet.net.patterns.length}`,
  );

  execSync(
    "node --experimental-strip-types scripts/build-network-map-lines.mjs",
    { stdio: "inherit", cwd: join(import.meta.dirname, "..") },
  );

  execSync(
    "node --experimental-strip-types scripts/build-downtown-hub.mjs",
    { stdio: "inherit", cwd: join(import.meta.dirname, "..") },
  );

  rmSync(work, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});