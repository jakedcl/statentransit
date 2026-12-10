/**
 * Compact per-stop timetable for SIM-scope routes, emitted by gtfs-build.mjs to
 * src/data/gtfs-timetable.json (separate from gtfs-schedule.json on purpose).
 *
 * File shape (short keys; no whitespace). Mirrors src/gtfs/timetable.ts `Timetable`:
 *   v  schema version (1)
 *   b  builtAt ISO timestamp
 *   r  route short names; a route index is a position in this array
 *   g  service groups. GTFS service_ids whose calendar AND calendar_dates are
 *      identical (e.g. the CA_/CH_/YU_ depot copies of the same weekday service)
 *      are merged into one group, so their times share one sorted list.
 *      Each group: [days, startYmd, endYmd, addedYmds[], removedYmds[]]
 *        days    7 chars "1"/"0" for Mon..Sun
 *        added   calendar_dates exception_type 1 (service runs even if days/range say no)
 *        removed calendar_dates exception_type 2 (service does not run that date)
 *   i  trip_id strings (GTFS); each departure references an index into this table
 *   h  trip_headsign strings (same indices as `i`)
 *   t  { stopId: entry[] } where stopId is the digits-only stop code used elsewhere.
 *      entry = [rd, groupIndex, m0, i0, d1, i1, d2, i2, ...]
 *        rd  routeIndex * 2 + directionId
 *        m0  first departure, whole minutes after service-day midnight (may be >= 1440
 *            for after-midnight GTFS times such as 25:10:00)
 *        iN  index into `i` for the trip_id serving that departure
 *        dN  minutes since the previous departure (delta encoding, ascending, no repeats)
 *
 * Departures are floored to whole minutes. Stops where riders cannot board
 * (pickup_type=1) and each trip's final stop are omitted.
 */

const DAY_FIELDS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

/** GTFS HH:MM:SS (hours may exceed 24) -> whole minutes, floored. */
export function gtfsTimeToWholeMinutes(time) {
  const [h, m, s] = String(time).split(":").map(Number);
  if (![h, m].every(Number.isFinite)) return null;
  return h * 60 + m + Math.floor((s || 0) / 60);
}

/**
 * @param {object} input
 * @param {string[]} input.routeShorts  SIM-scope route short names
 * @param {Map<string,{routeShortName:string,serviceId:string,directionId:number}>} input.tripMeta
 * @param {Array<Record<string,string>>} input.stopTimes  raw stop_times rows
 * @param {Array<Record<string,string>>} input.calendar  raw calendar rows
 * @param {Array<Record<string,string>>} input.calendarDates  raw calendar_dates rows
 * @param {(stopId:string)=>string} input.normStopCode
 * @param {string} input.builtAt
 */
export function buildTimetable({
  routeShorts,
  tripMeta,
  stopTimes,
  calendar,
  calendarDates,
  normStopCode,
  builtAt,
}) {
  const routeIndex = new Map(routeShorts.map((short, i) => [short, i]));

  // Last stop_sequence per trip: nobody boards at the terminal.
  const lastSeq = new Map();
  for (const row of stopTimes) {
    if (!tripMeta.has(row.trip_id)) continue;
    const seq = Number(row.stop_sequence) || 0;
    if (seq > (lastSeq.get(row.trip_id) ?? -1)) lastSeq.set(row.trip_id, seq);
  }

  // Service groups keyed by identical calendar + exceptions.
  const calendarByService = new Map(calendar.map((c) => [c.service_id, c]));
  const adds = new Map();
  const removes = new Map();
  for (const row of calendarDates) {
    const target = Number(row.exception_type) === 1 ? adds : removes;
    let set = target.get(row.service_id);
    if (!set) target.set(row.service_id, (set = new Set()));
    set.add(row.date);
  }
  const groupKeyToIndex = new Map();
  const groups = [];
  const groupByService = new Map();
  const groupFor = (serviceId) => {
    const cached = groupByService.get(serviceId);
    if (cached !== undefined) return cached;
    const cal = calendarByService.get(serviceId);
    const group = [
      cal ? DAY_FIELDS.map((d) => (cal[d] === "1" ? "1" : "0")).join("") : "0000000",
      cal?.start_date ?? "",
      cal?.end_date ?? "",
      [...(adds.get(serviceId) ?? [])].sort(),
      [...(removes.get(serviceId) ?? [])].sort(),
    ];
    const key = JSON.stringify(group);
    let index = groupKeyToIndex.get(key);
    if (index === undefined) {
      index = groups.length;
      groups.push(group);
      groupKeyToIndex.set(key, index);
    }
    groupByService.set(serviceId, index);
    return index;
  };

  const tripIdIndex = new Map();
  const tripIds = [];
  const tripHeadsigns = [];
  const tripIndex = (tripId) => {
    let idx = tripIdIndex.get(tripId);
    if (idx === undefined) {
      idx = tripIds.length;
      tripIds.push(tripId);
      const meta = tripMeta.get(tripId);
      tripHeadsigns.push(meta?.tripHeadsign || "");
      tripIdIndex.set(tripId, idx);
    }
    return idx;
  };

  // stop -> "rd:group" -> Map<minutes, tripId>
  const byStop = new Map();
  for (const row of stopTimes) {
    const meta = tripMeta.get(row.trip_id);
    if (!meta) continue;
    if (row.pickup_type === "1") continue;
    if ((Number(row.stop_sequence) || 0) >= lastSeq.get(row.trip_id)) continue;
    const minutes = gtfsTimeToWholeMinutes(row.departure_time || row.arrival_time);
    if (minutes === null) continue;
    const routeIdx = routeIndex.get(meta.routeShortName);
    if (routeIdx === undefined) continue;
    const rd = routeIdx * 2 + (meta.directionId === 1 ? 1 : 0);
    const key = `${rd}:${groupFor(meta.serviceId)}`;
    const stop = normStopCode(row.stop_id);
    let lists = byStop.get(stop);
    if (!lists) byStop.set(stop, (lists = new Map()));
    let minuteTrips = lists.get(key);
    if (!minuteTrips) lists.set(key, (minuteTrips = new Map()));
    if (!minuteTrips.has(minutes)) minuteTrips.set(minutes, row.trip_id);
  }

  const t = {};
  const stopIds = [...byStop.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const stop of stopIds) {
    const entries = [];
    for (const [key, minuteTrips] of byStop.get(stop)) {
      const [rd, g] = key.split(":").map(Number);
      const sorted = [...minuteTrips.keys()].sort((a, b) => a - b);
      const packed = [];
      for (let i = 0; i < sorted.length; i++) {
        const m = sorted[i];
        packed.push(i === 0 ? m : m - sorted[i - 1], tripIndex(minuteTrips.get(m)));
      }
      entries.push([rd, g, ...packed]);
    }
    entries.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    t[stop] = entries;
  }

  return { v: 1, b: builtAt, r: routeShorts, g: groups, i: tripIds, h: tripHeadsigns, t };
}
