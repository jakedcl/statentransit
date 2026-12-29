import type { SheetSnap } from "../shell/BottomSheet";

/** Bearing/pitch thresholds for showing the north-reset compass control. */
const BEARING_EPS_DEG = 0.5;
const PITCH_EPS_DEG = 0.5;

export function mapNeedsCompassControl(bearing: number, pitch: number): boolean {
  return Math.abs(bearing) > BEARING_EPS_DEG || Math.abs(pitch) > PITCH_EPS_DEG;
}

/**
 * Mobile: home hosts the layers toggle in its search row, and at full there is no map to layer.
 * Planner full sheet puts layers in `.sheet__header-tools`; shell.css keeps that slot beside Back
 * (not over the trailing home / plan-locate column).
 */
export function layersOnMapColumn(pathname: string, desktop: boolean, snap: SheetSnap): boolean {
  if (desktop) return true;
  if (pathname === "/") return false;
  return snap !== "full";
}