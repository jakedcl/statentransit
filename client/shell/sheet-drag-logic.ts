export type SheetSnap = "peek" | "half" | "full";

export const SHEET_SNAPS: SheetSnap[] = ["peek", "half", "full"];

/** Rubber-band resistance when dragging past peek/full. */
export function rubberBandHeight(height: number, min: number, max: number): number {
  if (height < min) return min - (min - height) * 0.28;
  if (height > max) return max + (height - max) * 0.28;
  return height;
}

export function nearestSnap(
  projected: number,
  heights: Record<SheetSnap, number>,
): SheetSnap {
  let best: SheetSnap = "half";
  let bestD = Infinity;
  for (const s of SHEET_SNAPS) {
    const d = Math.abs(heights[s] - projected);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

export function snapFromRelease(
  releasedHeight: number,
  velocityPxPerMs: number,
  heights: Record<SheetSnap, number>,
): SheetSnap {
  // Positive velocity = finger moved up → sheet grows.
  return nearestSnap(releasedHeight + velocityPxPerMs * 300, heights);
}

export type DragIntent = "sheet" | "scroll";

export function sheetContentScrollable(
  snap: SheetSnap,
  scrollAtHalf: boolean,
): boolean {
  return snap === "full" || (snap === "half" && scrollAtHalf);
}

/**
 * After the drag threshold, choose sheet resize vs scrolling inner content.
 * `dy` > 0 means the pointer moved down.
 */
export function dragIntentAfterThreshold(opts: {
  snap: SheetSnap;
  scrollAtHalf: boolean;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  fromHandleOrHeader: boolean;
  dy: number;
}): DragIntent {
  if (opts.fromHandleOrHeader) return "sheet";
  if (!sheetContentScrollable(opts.snap, opts.scrollAtHalf)) return "sheet";
  const canScroll = opts.scrollHeight > opts.clientHeight + 2;
  if (!canScroll) return "sheet";
  if (opts.dy > 0) {
    return opts.scrollTop <= 0 ? "sheet" : "scroll";
  }
  if (opts.snap !== "full") return "sheet";
  const maxScroll = opts.scrollHeight - opts.clientHeight;
  return opts.scrollTop < maxScroll - 1 ? "scroll" : "sheet";
}

export function isInteractiveSheetTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest("input, textarea, select, option, [contenteditable='true']"),
  );
}

/** Touch/pointer gesture should scroll `.sheet__content` natively (iOS momentum), not sheet JS drag. */
export function pointerShouldYieldToNativeScroll(
  opts: Parameters<typeof dragIntentAfterThreshold>[0],
): boolean {
  return dragIntentAfterThreshold(opts) === "scroll";
}

/** `touch-action` for the sheet body when content may use native overflow scrolling. */
export const SHEET_SCROLL_TOUCH_ACTION = "pan-y";