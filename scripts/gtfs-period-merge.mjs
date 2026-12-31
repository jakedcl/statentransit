/**
 * Keep the current SIM schedule period until a later feed actually starts.
 * Used by gtfs-build.mjs so a refresh never opens a coverage gap.
 */

const DAY_FIELDS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export function addDaysYmd(ymd, delta) {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const dt = new Date(Date.UTC(y, m, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

export function nyYmd(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .replaceAll("-", "");
}

function weekdayKey(ymd) {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6)) - 1;
  const d = Number(ymd.slice(6, 8));
  const utcDay = new Date(Date.UTC(y, m, d)).getUTCDay();
  return DAY_FIELDS[utcDay];
}

export function calendarSpan(schedule) {
  let minStart = "99991231";
  let maxEnd = "00000101";
  for (const cal of Object.values(schedule?.calendars ?? {})) {
    if (cal.startDate && cal.startDate < minStart) minStart = cal.startDate;
    if (cal.endDate && cal.endDate > maxEnd) maxEnd = cal.endDate;
  }
  for (const ex of schedule?.calendarDates ?? []) {
    if (ex.exceptionType === 1) {
      if (ex.date < minStart) minStart = ex.date;
      if (ex.date > maxEnd) maxEnd = ex.date;
    }
  }
  if (minStart === "99991231") minStart = "";
  if (maxEnd === "00000101") maxEnd = "";
  return { minStart, maxEnd };
}

export function activeServiceIdsForDate(schedule, ymd) {
  const active = new Set();
  const dayKey = weekdayKey(ymd);
  for (const [serviceId, cal] of Object.entries(schedule?.calendars ?? {})) {
    if (!cal?.startDate || !cal?.endDate) continue;
    if (ymd < cal.startDate || ymd > cal.endDate) continue;
    if (cal[dayKey]) active.add(serviceId);
  }
  for (const ex of schedule?.calendarDates ?? []) {
    if (ex.date !== ymd) continue;
    if (ex.exceptionType === 1) active.add(ex.serviceId);
    else active.delete(ex.serviceId);
  }
  return active;
}

export function scheduleHasServiceOn(schedule, ymd) {
  return activeServiceIdsForDate(schedule, ymd).size > 0;
}

function timetableGroupRunsOn(group, ymd) {
  const [days, start, end, added, removed] = group;
  if ((added ?? []).includes(ymd)) return true;
  if ((removed ?? []).includes(ymd)) return false;
  if (!start || !end) return false;
  const maskIndex = (new Date(Date.UTC(
    Number(ymd.slice(0, 4)),
    Number(ymd.slice(4, 6)) - 1,
    Number(ymd.slice(6, 8)),
  )).getUTCDay() + 6) % 7;
  return ymd >= start && ymd <= end && days?.[maskIndex] === "1";
}

export function timetableHasServiceOn(timetable, ymd) {
  return (timetable?.g ?? []).some((group) => timetableGroupRunsOn(group, ymd));
}

/**
 * Keep yesterday as well as today so after-midnight trips from the previous
 * service day still have a schedule.
 */
export function shouldKeepPreviousPeriod(previousSchedule, nextSchedule, todayYmd) {
  if (!previousSchedule?.calendars || !nextSchedule?.calendars) return false;
  const { minStart: nextStart } = calendarSpan(nextSchedule);
  if (!nextStart) return false;
  const yesterday = addDaysYmd(todayYmd, -1);
  if (nextStart <= yesterday) return false;
  for (let ymd = yesterday; ymd < nextStart; ymd = addDaysYmd(ymd, 1)) {
    if (
      scheduleHasServiceOn(previousSchedule, ymd) &&
      !scheduleHasServiceOn(nextSchedule, ymd)
    ) {
      return true;
    }
  }
  return false;
}

function clipCalendar(cal, lastYmd) {
  if (!cal) return null;
  const startDate = cal.startDate ?? "";
  let endDate = cal.endDate ?? "";
  if (startDate && startDate > lastYmd) return null;
  if (endDate && endDate > lastYmd) endDate = lastYmd;
  if (startDate && endDate && startDate > endDate) return null;
  return { ...cal, startDate, endDate };
}

function datesOnOrBefore(dates, lastYmd) {
  return (dates ?? []).filter((d) => d <= lastYmd);
}

function clipTimetableGroup(group, lastYmd) {
  const days = group[0] ?? "0000000";
  let start = group[1] ?? "";
  let end = group[2] ?? "";
  const added = datesOnOrBefore(group[3], lastYmd).slice().sort();
  const removed = datesOnOrBefore(group[4], lastYmd).slice().sort();
  if (start && start > lastYmd && added.length === 0) return null;
  if (end && end > lastYmd) end = lastYmd;
  if (start && end && start > end && added.length === 0) return null;
  if ((!start || !end) && added.length === 0 && days === "0000000") return null;
  return [days, start, end, added, removed];
}

function remapServiceId(serviceId, idMap) {
  return idMap.get(serviceId) ?? serviceId;
}

function uniqueOldServiceId(serviceId, taken, lastYmd) {
  const base = `${serviceId}__until_${lastYmd}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

function sortCalendarDates(rows) {
  return [...rows].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.serviceId !== b.serviceId) return a.serviceId < b.serviceId ? -1 : 1;
    return (a.exceptionType ?? 0) - (b.exceptionType ?? 0);
  });
}

function sortWindows(windows) {
  return [...windows].sort((a, b) => {
    if (a.serviceId !== b.serviceId) return a.serviceId < b.serviceId ? -1 : 1;
    if ((a.directionId ?? 0) !== (b.directionId ?? 0)) {
      return (a.directionId ?? 0) - (b.directionId ?? 0);
    }
    if ((a.firstDeparture ?? "") !== (b.firstDeparture ?? "")) {
      return (a.firstDeparture ?? "") < (b.firstDeparture ?? "") ? -1 : 1;
    }
    return (a.lastDeparture ?? "") < (b.lastDeparture ?? "") ? -1 : 1;
  });
}

function dedupeWindows(windows) {
  const seen = new Set();
  const out = [];
  for (const window of sortWindows(windows)) {
    const key = `${window.serviceId}:${window.directionId}:${window.firstDeparture}:${window.lastDeparture}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(window);
  }
  return out;
}

function dedupeStopDepartures(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    const key = `${row.routeShortName}:${row.serviceId}:${row.directionId}:${row.firstDeparture}:${row.lastDeparture}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function clipScheduleToOnOrBefore(schedule, lastYmd) {
  const calendars = {};
  for (const [serviceId, cal] of Object.entries(schedule.calendars ?? {})) {
    const clipped = clipCalendar(cal, lastYmd);
    if (clipped) calendars[serviceId] = clipped;
  }
  const calendarDates = (schedule.calendarDates ?? []).filter(
    (row) => row.date <= lastYmd,
  );
  const exceptionDatesByService = new Map();
  for (const row of calendarDates) {
    if (calendars[row.serviceId]) continue;
    let dates = exceptionDatesByService.get(row.serviceId);
    if (!dates) exceptionDatesByService.set(row.serviceId, (dates = []));
    dates.push(row.date);
  }
  for (const [serviceId, dates] of exceptionDatesByService) {
    dates.sort();
    calendars[serviceId] = {
      monday: false,
      tuesday: false,
      wednesday: false,
      thursday: false,
      friday: false,
      saturday: false,
      sunday: false,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
    };
  }

  const keepService = new Set(Object.keys(calendars));
  for (const row of calendarDates) keepService.add(row.serviceId);

  const routes = {};
  for (const [short, route] of Object.entries(schedule.routes ?? {})) {
    routes[short] = {
      ...route,
      windows: (route.windows ?? []).filter((w) => keepService.has(w.serviceId)),
    };
  }

  const stopDepartures = {};
  for (const [stopId, rows] of Object.entries(schedule.stopDepartures ?? {})) {
    stopDepartures[stopId] = (rows ?? []).filter((row) => keepService.has(row.serviceId));
  }

  return {
    ...schedule,
    calendars,
    calendarDates,
    routes,
    stopDepartures,
  };
}

function renameScheduleServices(schedule, idMap) {
  if (idMap.size === 0) return schedule;
  const calendars = {};
  for (const [serviceId, cal] of Object.entries(schedule.calendars ?? {})) {
    calendars[remapServiceId(serviceId, idMap)] = cal;
  }
  const calendarDates = (schedule.calendarDates ?? []).map((row) => ({
    ...row,
    serviceId: remapServiceId(row.serviceId, idMap),
  }));
  const routes = {};
  for (const [short, route] of Object.entries(schedule.routes ?? {})) {
    routes[short] = {
      ...route,
      windows: (route.windows ?? []).map((w) => ({
        ...w,
        serviceId: remapServiceId(w.serviceId, idMap),
      })),
    };
  }
  const stopDepartures = {};
  for (const [stopId, rows] of Object.entries(schedule.stopDepartures ?? {})) {
    stopDepartures[stopId] = (rows ?? []).map((row) => ({
      ...row,
      serviceId: remapServiceId(row.serviceId, idMap),
    }));
  }
  return { ...schedule, calendars, calendarDates, routes, stopDepartures };
}

function mergeUndatedScheduleFields(previous, next) {
  const stops = { ...(next.stops ?? {}), ...(previous.stops ?? {}) };
  for (const [id, stop] of Object.entries(next.stops ?? {})) {
    if (!stops[id]) stops[id] = stop;
  }

  const routeKeys = new Set([
    ...Object.keys(previous.routes ?? {}),
    ...Object.keys(next.routes ?? {}),
  ]);

  const routeDirectionStops = { ...(previous.routeDirectionStops ?? {}) };
  const routeDirectionBoardStops = { ...(previous.routeDirectionBoardStops ?? {}) };
  const routeDirectionAlightStops = { ...(previous.routeDirectionAlightStops ?? {}) };
  const routeDirectionPatterns = { ...(previous.routeDirectionPatterns ?? {}) };

  for (const short of Object.keys(next.routes ?? {})) {
    if (previous.routes?.[short]) continue;
    if (next.routeDirectionStops?.[short]) {
      routeDirectionStops[short] = next.routeDirectionStops[short];
    }
    if (next.routeDirectionBoardStops?.[short]) {
      routeDirectionBoardStops[short] = next.routeDirectionBoardStops[short];
    }
    if (next.routeDirectionAlightStops?.[short]) {
      routeDirectionAlightStops[short] = next.routeDirectionAlightStops[short];
    }
    if (next.routeDirectionPatterns?.[short]) {
      routeDirectionPatterns[short] = next.routeDirectionPatterns[short];
    }
  }

  return {
    stops,
    routeDirectionStops,
    routeDirectionBoardStops,
    routeDirectionAlightStops,
    routeDirectionPatterns,
    feedStopCount: Math.max(
      previous.feedStopCount ?? 0,
      next.feedStopCount ?? 0,
      Object.keys(stops).length,
    ),
    routeKeys,
  };
}

export function mergeSchedules(previous, next, lastOldYmd) {
  const clipped = clipScheduleToOnOrBefore(previous, lastOldYmd);
  const taken = new Set([
    ...Object.keys(clipped.calendars ?? {}),
    ...Object.keys(next.calendars ?? {}),
  ]);
  const idMap = new Map();
  for (const serviceId of Object.keys(clipped.calendars ?? {})) {
    if (next.calendars?.[serviceId]) {
      const renamed = uniqueOldServiceId(serviceId, taken, lastOldYmd);
      idMap.set(serviceId, renamed);
      taken.add(renamed);
    }
  }
  const oldPart = renameScheduleServices(clipped, idMap);
  const undated = mergeUndatedScheduleFields(previous, next);

  const calendars = { ...oldPart.calendars, ...next.calendars };
  const calendarDates = sortCalendarDates([
    ...(oldPart.calendarDates ?? []),
    ...(next.calendarDates ?? []),
  ]);

  const routes = {};
  for (const short of [...undated.routeKeys].sort()) {
    const prevRoute = oldPart.routes?.[short];
    const nextRoute = next.routes?.[short];
    const windows = dedupeWindows([
      ...(prevRoute?.windows ?? []).filter((w) => oldPart.calendars[w.serviceId]),
      ...(nextRoute?.windows ?? []),
    ]);
    routes[short] = {
      routeId: nextRoute?.routeId ?? prevRoute?.routeId ?? short,
      windows,
    };
  }

  const stopDepartures = {};
  const stopIds = new Set([
    ...Object.keys(oldPart.stopDepartures ?? {}),
    ...Object.keys(next.stopDepartures ?? {}),
  ]);
  for (const stopId of [...stopIds].sort()) {
    stopDepartures[stopId] = dedupeStopDepartures([
      ...(oldPart.stopDepartures?.[stopId] ?? []).filter((row) =>
        oldPart.calendars[row.serviceId],
      ),
      ...(next.stopDepartures?.[stopId] ?? []),
    ]);
  }

  return {
    ...next,
    feedStopCount: undated.feedStopCount,
    calendars,
    calendarDates,
    routes,
    stopDepartures,
    stops: undated.stops,
    routeDirectionStops: undated.routeDirectionStops,
    routeDirectionBoardStops: undated.routeDirectionBoardStops,
    routeDirectionAlightStops: undated.routeDirectionAlightStops,
    routeDirectionPatterns: undated.routeDirectionPatterns,
  };
}

function entryTripIndices(entry) {
  const paired = entry.length > 2 && (entry.length - 2) % 2 === 0;
  const indices = [];
  if (!paired) return indices;
  for (let i = 3; i < entry.length; i += 2) indices.push(entry[i]);
  return indices;
}

function remapPackedEntry(entry, routeMap, groupMap, tripMap) {
  const rd = entry[0];
  const oldRoute = Math.floor(rd / 2);
  const dir = rd % 2;
  const newRoute = routeMap.get(oldRoute);
  const newGroup = groupMap.get(entry[1]);
  if (newRoute === undefined || newGroup === undefined) return null;
  const out = [newRoute * 2 + dir, newGroup];
  const paired = entry.length > 2 && (entry.length - 2) % 2 === 0;
  if (!paired) {
    for (let i = 2; i < entry.length; i++) out.push(entry[i]);
    return out;
  }
  for (let i = 2; i < entry.length; i += 2) {
    out.push(entry[i]);
    const oldTrip = entry[i + 1];
    out.push(tripMap.get(oldTrip) ?? oldTrip);
  }
  return out;
}

function clipTimetableToOnOrBefore(timetable, lastYmd) {
  const keptGroups = [];
  const groupMap = new Map();
  for (let i = 0; i < (timetable.g ?? []).length; i++) {
    const clipped = clipTimetableGroup(timetable.g[i], lastYmd);
    if (!clipped) continue;
    groupMap.set(i, keptGroups.length);
    keptGroups.push(clipped);
  }

  const usedTrips = new Set();
  const t = {};
  for (const [stopId, entries] of Object.entries(timetable.t ?? {})) {
    const kept = [];
    for (const entry of entries) {
      if (!groupMap.has(entry[1])) continue;
      kept.push(entry);
      for (const idx of entryTripIndices(entry)) usedTrips.add(idx);
    }
    if (kept.length) t[stopId] = kept;
  }

  const tripIds = [];
  const tripHeadsigns = [];
  const tripMap = new Map();
  for (const idx of [...usedTrips].sort((a, b) => a - b)) {
    tripMap.set(idx, tripIds.length);
    tripIds.push(timetable.i?.[idx] ?? "");
    tripHeadsigns.push(timetable.h?.[idx] ?? "");
  }

  const routeMap = new Map((timetable.r ?? []).map((_, i) => [i, i]));
  const remappedT = {};
  for (const [stopId, entries] of Object.entries(t)) {
    remappedT[stopId] = entries
      .map((entry) => remapPackedEntry(entry, routeMap, groupMap, tripMap))
      .filter(Boolean);
  }

  return {
    v: 1,
    b: timetable.b,
    r: [...(timetable.r ?? [])],
    g: keptGroups,
    i: tripIds,
    h: tripHeadsigns,
    t: remappedT,
  };
}

export function mergeTimetables(previous, next, lastOldYmd) {
  const oldPart = clipTimetableToOnOrBefore(previous, lastOldYmd);
  const routes = [...(oldPart.r ?? [])];
  for (const short of next.r ?? []) {
    if (!routes.includes(short)) routes.push(short);
  }

  const groups = [...(oldPart.g ?? []), ...(next.g ?? [])];
  const groupOffset = oldPart.g?.length ?? 0;

  const tripIds = [...(oldPart.i ?? [])];
  const tripHeadsigns = [...(oldPart.h ?? [])];
  const nextTripMap = new Map();
  for (let i = 0; i < (next.i ?? []).length; i++) {
    const id = next.i[i];
    let idx = tripIds.indexOf(id);
    if (idx === -1) {
      idx = tripIds.length;
      tripIds.push(id);
      tripHeadsigns.push(next.h?.[i] ?? "");
    }
    nextTripMap.set(i, idx);
  }

  const oldRouteMap = new Map((oldPart.r ?? []).map((short, i) => [i, routes.indexOf(short)]));
  const nextRouteMap = new Map((next.r ?? []).map((short, i) => [i, routes.indexOf(short)]));
  const oldGroupMap = new Map((oldPart.g ?? []).map((_, i) => [i, i]));
  const nextGroupMap = new Map((next.g ?? []).map((_, i) => [i, i + groupOffset]));
  const oldTripMap = new Map((oldPart.i ?? []).map((_, i) => [i, i]));

  const t = {};
  const stopIds = new Set([
    ...Object.keys(oldPart.t ?? {}),
    ...Object.keys(next.t ?? {}),
  ]);
  for (const stopId of [...stopIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const entries = [];
    for (const entry of oldPart.t?.[stopId] ?? []) {
      const remapped = remapPackedEntry(entry, oldRouteMap, oldGroupMap, oldTripMap);
      if (remapped) entries.push(remapped);
    }
    for (const entry of next.t?.[stopId] ?? []) {
      const remapped = remapPackedEntry(entry, nextRouteMap, nextGroupMap, nextTripMap);
      if (remapped) entries.push(remapped);
    }
    entries.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (entries.length) t[stopId] = entries;
  }

  return {
    v: 1,
    b: next.b,
    r: routes,
    g: groups,
    i: tripIds,
    h: tripHeadsigns,
    t,
  };
}

function shapeRefsForRoute(route) {
  const refs = [];
  for (const dir of route?.directions ?? []) {
    if (dir.shapeRef) refs.push(dir.shapeRef);
  }
  return refs;
}

export function mergeNetworkMaps(previous, next) {
  if (!previous) return next;
  const routes = { ...(previous.routes ?? {}) };
  const stops = { ...(previous.stops ?? {}) };
  const shapes = { ...(previous.shapes ?? {}) };
  const shapesRaw = { ...(previous.shapesRaw ?? previous.shapes ?? {}) };

  for (const [id, stop] of Object.entries(next.stops ?? {})) {
    if (!stops[id]) stops[id] = stop;
  }
  for (const [route, data] of Object.entries(next.routes ?? {})) {
    if (routes[route]) continue;
    routes[route] = data;
    for (const ref of shapeRefsForRoute(data)) {
      if (next.shapes?.[ref] && !shapes[ref]) shapes[ref] = next.shapes[ref];
      if (next.shapesRaw?.[ref] && !shapesRaw[ref]) shapesRaw[ref] = next.shapesRaw[ref];
    }
  }

  return {
    ...previous,
    builtAt: next.builtAt ?? previous.builtAt,
    routeCount: Object.keys(routes).length,
    shapes,
    shapesRaw,
    stops,
    routes,
  };
}

/**
 * @param {object} input
 * @param {object|null} input.previousSchedule
 * @param {object|null} input.previousTimetable
 * @param {object|null} input.previousNetworkMap
 * @param {object} input.nextSchedule
 * @param {object} input.nextTimetable
 * @param {object} input.nextNetworkMap
 * @param {string} input.todayYmd
 */
export function mergeGtfsPeriods(input) {
  const {
    previousSchedule,
    previousTimetable,
    previousNetworkMap,
    nextSchedule,
    nextTimetable,
    nextNetworkMap,
    todayYmd,
  } = input;

  if (
    !shouldKeepPreviousPeriod(previousSchedule, nextSchedule, todayYmd) ||
    !previousTimetable
  ) {
    return {
      keptPrevious: false,
      schedule: nextSchedule,
      timetable: nextTimetable,
      networkMap: nextNetworkMap,
    };
  }

  const { minStart: nextStart } = calendarSpan(nextSchedule);
  const lastOldYmd = addDaysYmd(nextStart, -1);
  return {
    keptPrevious: true,
    lastOldYmd,
    schedule: mergeSchedules(previousSchedule, nextSchedule, lastOldYmd),
    timetable: mergeTimetables(previousTimetable, nextTimetable, lastOldYmd),
    networkMap: mergeNetworkMaps(previousNetworkMap, nextNetworkMap),
  };
}
