import { vehicleKey } from "../shell/scene";
import type { CompactNetworkVehicle } from "./types";

const CELL = 0.00015;

export type BusOverlapLayout = {
  /** Pixel offset from MapLibre anchor (east, south in screen space). */
  offsetX: number;
  offsetY: number;
  /** Draw order: higher = on top. */
  zIndex: number;
};

function cellKey(lat: number, lon: number): string {
  return `${Math.round(lat / CELL)}:${Math.round(lon / CELL)}`;
}

/** Spread co-located markers in a small ring; idle buses sit below running ones. */
export function layoutBusOverlaps(
  vehicles: readonly CompactNetworkVehicle[],
  idle: (route: string) => boolean,
  selectedId: string | null,
): Map<string, BusOverlapLayout> {
  const byCell = new Map<string, CompactNetworkVehicle[]>();
  for (const v of vehicles) {
    const key = cellKey(v.lat, v.lon);
    const list = byCell.get(key);
    if (list) list.push(v);
    else byCell.set(key, [v]);
  }

  const out = new Map<string, BusOverlapLayout>();
  for (const group of byCell.values()) {
    const sorted = [...group].sort((a, b) => {
      const sa = selectedId === vehicleKey(a) ? 2 : idle(a.route) ? 0 : 1;
      const sb = selectedId === vehicleKey(b) ? 2 : idle(b.route) ? 0 : 1;
      return sa - sb;
    });
    sorted.forEach((v, index) => {
      const id = vehicleKey(v);
      const selected = selectedId === id;
      const isIdle = idle(v.route);
      let zIndex = isIdle ? 1 : 2;
      if (selected) zIndex = 3;
      if (index === 0) {
        out.set(id, { offsetX: 0, offsetY: 0, zIndex });
        return;
      }
      const angleDeg = (index * 137.5) % 360;
      const rad = (angleDeg * Math.PI) / 180;
      const radius = 5 + Math.min(index, 3);
      out.set(id, {
        offsetX: Math.round(Math.cos(rad) * radius),
        offsetY: Math.round(Math.sin(rad) * radius),
        zIndex,
      });
    });
  }
  return out;
}