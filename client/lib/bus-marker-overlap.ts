import { vehicleKey } from "../shell/scene";
import type { CompactNetworkVehicle } from "./types";

/** ~25m in degrees; buses closer than this fan apart on screen. */
const PROXIMITY_DEG = 0.00022;

/** Screen-space ring radius (px) so stacked discs stay partially visible. */
const FAN_RADIUS_PX = 12;

export type BusOverlapLayout = {
  /** Pixel offset from MapLibre anchor (east, south in screen space). */
  offsetX: number;
  offsetY: number;
  /** Draw order: higher = on top. */
  zIndex: number;
};

function near(a: CompactNetworkVehicle, b: CompactNetworkVehicle): boolean {
  return (
    Math.abs(a.lat - b.lat) <= PROXIMITY_DEG && Math.abs(a.lon - b.lon) <= PROXIMITY_DEG
  );
}

function clusterVehicles(vehicles: readonly CompactNetworkVehicle[]): CompactNetworkVehicle[][] {
  const parent = vehicles.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      if (near(vehicles[i]!, vehicles[j]!)) unite(i, j);
    }
  }
  const groups = new Map<number, CompactNetworkVehicle[]>();
  for (let i = 0; i < vehicles.length; i++) {
    const root = find(i);
    const list = groups.get(root);
    if (list) list.push(vehicles[i]!);
    else groups.set(root, [vehicles[i]!]);
  }
  return [...groups.values()];
}

/** Spread nearby markers on a small ring; idle buses sit below running ones. */
export function layoutBusOverlaps(
  vehicles: readonly CompactNetworkVehicle[],
  idle: (route: string) => boolean,
  selectedId: string | null,
): Map<string, BusOverlapLayout> {
  const out = new Map<string, BusOverlapLayout>();

  for (const group of clusterVehicles(vehicles)) {
    const sorted = [...group].sort((a, b) => {
      const sa = selectedId === vehicleKey(a) ? 2 : idle(a.route) ? 0 : 1;
      const sb = selectedId === vehicleKey(b) ? 2 : idle(b.route) ? 0 : 1;
      return sa - sb;
    });

    const n = sorted.length;
    const radius =
      n > 1 ? FAN_RADIUS_PX + Math.min(4, Math.max(0, n - 2)) : 0;

    sorted.forEach((v, index) => {
      const id = vehicleKey(v);
      const selected = selectedId === id;
      const isIdle = idle(v.route);
      let zIndex = isIdle ? 1 : 2;
      if (selected) zIndex = 3;

      if (n === 1) {
        out.set(id, { offsetX: 0, offsetY: 0, zIndex });
        return;
      }
      const angleDeg = (360 / n) * index - 90;
      const rad = (angleDeg * Math.PI) / 180;
      out.set(id, {
        offsetX: Math.round(Math.cos(rad) * radius),
        offsetY: Math.round(Math.sin(rad) * radius),
        zIndex,
      });
    });
  }

  return out;
}