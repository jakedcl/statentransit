import type { SheetSnap } from "../shell/BottomSheet";

/** Bearing/pitch thresholds for showing the north-reset compass control. */
const BEARING_EPS_DEG = 0.5;
const PITCH_EPS_DEG = 0.5;

export function mapNeedsCompassControl(bearing: number, pitch: number): boolean {
  return Math.abs(bearing) > BEARING_EPS_DEG || Math.abs(pitch) > PITCH_EPS_DEG;
}

/** Mobile: home and planner full sheet host the layers toggle in sheet chrome, not the map column. */
export function layersOnMapColumn(pathname: string, desktop: boolean, snap: SheetSnap): boolean {
  if (desktop) return true;
  if (pathname === "/") return false;
  if (pathname === "/plan" && snap === "full") return false;
  return true;
}