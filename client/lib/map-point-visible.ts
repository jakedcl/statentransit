import type { PaddingOptions } from "maplibre-gl";

export type ProjectedPoint = { x: number; y: number };

/**
 * True when a projected point sits comfortably inside the unobscured map
 * (padding already accounts for the sheet, bars, and controls).
 */
export function projectedPointIsComfortable(
  point: ProjectedPoint,
  size: { width: number; height: number },
  padding: Required<PaddingOptions>,
  margin = 28,
): boolean {
  return (
    point.x >= padding.left + margin &&
    point.x <= size.width - padding.right - margin &&
    point.y >= padding.top + margin &&
    point.y <= size.height - padding.bottom - margin
  );
}
