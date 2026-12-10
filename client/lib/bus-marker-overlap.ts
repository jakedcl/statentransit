import { vehicleKey } from "../shell/scene";
import type { CompactNetworkVehicle } from "./types";

/** ~25m in degrees (fallback when no map projection). */
const PROXIMITY_DEG = 0.00028;

/** Screen pixels; markers closer than this on the map fan apart. */
const SCREEN_PROXIMITY_PX = 28;

/** Screen-space ring radius so stacked discs stay partially visible. */
const FAN_RADIUS_PX = 14;

export type BusOverlapLayout = {
  offsetX: number;
  offsetY: number;
  zIndex: number;
};

export type BusMarkerProject = (v: CompactNetworkVehicle) => { x: number; y: number };

function nearGeo(a: CompactNetworkVehicle, b: CompactNetworkVehicle): boolean {
  return (
    Math.abs(a.lat - b.lat) <= PROXIMITY_DEG && Math.abs(a.lon - b.lon) <= PROXIMITY_DEG
  );
}

function overlapScale(mapZoom: number | undefined): number {
  if (mapZoom == null || !Number.isFinite(mapZoom)) return 1;
  if (mapZoom <= 10.5) return 1.55;
  if (mapZoom <= 12) return 1.4;
  if (mapZoom <= 14) return 1.15;
  return 1;
}

function nearScreen(
  a: CompactNetworkVehicle,
  b: CompactNetworkVehicle,
  project: BusMarkerProject,
  screenPx: number,
): boolean {
  const pa = project(a);
  const pb = project(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y) <= screenPx;
}

function clusterVehicles(
  vehicles: readonly CompactNetworkVehicle[],
  project: BusMarkerProject | undefined,
  screenPx: number,
): CompactNetworkVehicle[][] {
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
  const close = project
    ? (a: CompactNetworkVehicle, b: CompactNetworkVehicle) =>
        nearScreen(a, b, project, screenPx)
    : nearGeo;

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      if (close(vehicles[i]!, vehicles[j]!)) unite(i, j);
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
  project?: BusMarkerProject,
  mapZoom?: number,
): Map<string, BusOverlapLayout> {
  const out = new Map<string, BusOverlapLayout>();
  const scale = overlapScale(mapZoom);
  const screenPx = SCREEN_PROXIMITY_PX * scale;

  for (const group of clusterVehicles(vehicles, project, screenPx)) {
    const sorted = [...group].sort((a, b) => {
      const sa = selectedId === vehicleKey(a) ? 2 : idle(a.route) ? 0 : 1;
      const sb = selectedId === vehicleKey(b) ? 2 : idle(b.route) ? 0 : 1;
      return sa - sb;
    });

    const n = sorted.length;
    const radius =
      n > 1
        ? FAN_RADIUS_PX * scale + Math.min(5, Math.max(0, n - 2))
        : 0;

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