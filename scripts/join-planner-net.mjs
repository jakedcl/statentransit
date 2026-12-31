/**
 * Join per-agency RawNet files into one planner schedule.
 * firstDate is the earliest input firstDate, never today's date.
 */
import { createHash } from "node:crypto";

export const PLANNER_NET_AGENCY_FILES = [
  "src/data/net/mta-nyct-sim.json",
  "src/data/net/nyc-dot-siferry.json",
  "src/data/net/nyc-ferry.json",
];

/** Gzip ceiling for the joined file. S2 landed ~107 KB gzip; the plan's 75 KB assumed a smaller encode. */
export const PLANNER_NET_GZIP_LIMIT = 120 * 1024;

function ymdUtc(ymd) {
  return Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6));
}

function daysBetweenYmd(from, to) {
  return Math.round((ymdUtc(to) - ymdUtc(from)) / 86_400_000);
}

function assertYmd(value, label) {
  if (!/^\d{8}$/.test(value)) throw new Error(`${label} is not YYYYMMDD: ${value}`);
}

/**
 * @param {object[]} nets RawNet objects, one per agency
 */
export function joinPlannerNets(nets) {
  if (!nets.length) throw new Error("joinPlannerNets needs at least one RawNet");

  for (const net of nets) {
    assertYmd(net.firstDate, "firstDate");
    if (!Array.isArray(net.services) || !net.services.length) {
      throw new Error("RawNet is missing services");
    }
    if (!Array.isArray(net.patterns)) throw new Error("RawNet is missing patterns");
  }

  const firstDate = nets.map((n) => n.firstDate).reduce((a, b) => (a < b ? a : b));
  const stops = {};
  const routes = {};
  const feeds = {};
  const shifted = [];

  for (const net of nets) {
    const shift = daysBetweenYmd(firstDate, net.firstDate);
    if (shift < 0) throw new Error(`firstDate ${net.firstDate} is before joined ${firstDate}`);

    for (const [id, stop] of Object.entries(net.stops ?? {})) {
      const prev = stops[id];
      if (prev && JSON.stringify(prev) !== JSON.stringify(stop)) {
        throw new Error(`stop ${id} differs between agency files`);
      }
      stops[id] = stop;
    }
    for (const [id, route] of Object.entries(net.routes ?? {})) {
      const prev = routes[id];
      if (prev && JSON.stringify(prev) !== JSON.stringify(route)) {
        throw new Error(`route ${id} differs between agency files`);
      }
      routes[id] = route;
    }
    Object.assign(feeds, net.feeds ?? {});

    shifted.push({
      net,
      services: net.services.map((bits) => `${"0".repeat(shift)}${bits}`),
    });
  }

  const width = Math.max(...shifted.flatMap((row) => row.services.map((bits) => bits.length)));
  const services = [];
  const serviceIndex = new Map();
  const intern = (bits) => {
    const padded = bits.padEnd(width, "0");
    let index = serviceIndex.get(padded);
    if (index === undefined) {
      index = services.length;
      services.push(padded);
      serviceIndex.set(padded, index);
    }
    return index;
  };

  const patterns = [];
  for (const { net, services: local } of shifted) {
    const remap = local.map((bits) => intern(bits));
    for (const pattern of net.patterns) {
      patterns.push({
        ...pattern,
        trips: pattern.trips.map((trip) => {
          const service = remap[trip[0]];
          if (service === undefined) {
            throw new Error(`pattern ${pattern.route} trip service ${trip[0]} is out of range`);
          }
          return trip[3] !== undefined
            ? [service, trip[1], trip[2], trip[3]]
            : [service, trip[1], trip[2]];
        }),
      });
    }
  }

  if (!Object.keys(feeds).length) throw new Error("joined RawNet has no feeds");
  return { firstDate, feeds, stops, routes, services, patterns };
}

export function plannerNetHash(json) {
  return createHash("sha256").update(json).digest("hex").slice(0, 12);
}

export function plannerNetPointer(raw, hash) {
  return {
    path: `/data/transit-net-${hash}.json`,
    hash,
    firstDate: raw.firstDate,
    feeds: raw.feeds,
  };
}
