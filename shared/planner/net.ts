import { meters } from "./geo.ts";
import type { Call, Near, Net, Pattern, Point, RawNet, Stop } from "./types.ts";

export function buildNet<M extends string = string, D extends string = string>(
  raw: RawNet<M, D>,
  regionOf: (p: Point) => string,
): Net<M, D> {
  const patterns = raw.patterns.map((p, id) => ({ ...p, id }));
  const calls: Net<M, D>["calls"] = new Map();
  for (const pattern of patterns) {
    pattern.stops.forEach((stop, index) => {
      let list = calls.get(stop);
      if (!list) {
        list = [];
        calls.set(stop, list);
      }
      list.push({ pattern, index });
    });
  }
  return {
    firstDate: raw.firstDate,
    feeds: raw.feeds,
    services: raw.services,
    patterns,
    calls,
    stops: new Map(
      Object.entries(raw.stops).map(([id, s]) => [id, { id, ...s, region: regionOf(s) }]),
    ),
    routes: new Map(Object.entries(raw.routes).map(([id, r]) => [id, { id, ...r }])),
  };
}

export const canBoard = (p: Pattern, i: number) => i < p.stops.length - 1 && !(p.noBoard && p.noBoard.indexOf(i) >= 0);
export const canExit = (p: Pattern, i: number) => i > 0 && !(p.noExit && p.noExit.indexOf(i) >= 0);

export function nearest<M extends string = string>(
  net: Net<M>,
  from: Point,
  limit: number,
  keep: (s: Stop<M>) => boolean,
): Near<M>[] {
  return [...net.stops.values()]
    .filter(keep)
    .map((stop) => ({ stop, distance: meters(from, stop) }))
    .filter((s) => s.distance <= limit)
    .sort((a, b) => a.distance - b.distance);
}

export type { Call };
