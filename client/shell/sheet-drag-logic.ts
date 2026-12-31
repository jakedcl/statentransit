export type SheetSnap = "peek" | "half" | "full";

export const SHEET_SNAPS: SheetSnap[] = ["peek", "half", "full"];

export const SHEET_DRAG_THRESHOLD_PX = 10;
/** The handle and header never scroll, so a drag there can start sooner. */
export const SHEET_HANDLE_THRESHOLD_PX = 4;

/** Only the last moments of a drag decide the flick; a pause before letting go kills it. */
const RELEASE_WINDOW_MS = 100;

/** Speed at release in px/ms. Positive = finger moving up = sheet growing. */
export function releaseVelocity(samples: { t: number; y: number }[], now: number): number {
  const recent = samples.filter((s) => now - s.t <= RELEASE_WINDOW_MS);
  if (recent.length < 2) return 0;
  const a = recent[0];
  const b = recent[recent.length - 1];
  return b.t > a.t ? (a.y - b.y) / (b.t - a.t) : 0;
}

/** Rubber-band resistance when dragging past peek/full. */
export function rubberBandHeight(height: number, min: number, max: number): number {
  const edge = Math.max(min, Math.min(height, max));
  const extra = height - edge;
  // Gradually stiffen, keeping the handle reachable even after a long pull.
  return edge + extra / (3 + Math.abs(extra) / 48);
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
  // Momentum adds at most one step. Crossing the middle still allows a long
  // swipe to travel all the way between peek and full.
  const step = Math.min(heights.half - heights.peek, heights.full - heights.half);
  const travel = Math.sign(velocityPxPerMs) * Math.min(Math.abs(velocityPxPerMs) * 240, step);
  return nearestSnap(releasedHeight + travel, heights);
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

export type TouchDragPhase = "pending" | "drag" | "yield";

/**
 * After the touch drag threshold on scrollable sheet content, decide whether to
 * take over the gesture for a sheet drag or leave native scrolling (momentum).
 * Uses `startScrollTop` from touchstart; `scrollTop` is current when threshold crossed.
 */
export function touchDragPhaseAfterThreshold(opts: {
  startScrollTop: number;
  scrollTop: number;
  dy: number;
  snap: SheetSnap;
  scrollAtHalf: boolean;
  scrollHeight: number;
  clientHeight: number;
}): TouchDragPhase {
  if (opts.startScrollTop > 0) return "yield";
  if (Math.abs(opts.dy) < SHEET_DRAG_THRESHOLD_PX) return "pending";
  if (opts.dy < 0 && opts.snap === "full") return "yield";
  const intent = dragIntentAfterThreshold({
    snap: opts.snap,
    scrollAtHalf: opts.scrollAtHalf,
    scrollTop: opts.scrollTop,
    scrollHeight: opts.scrollHeight,
    clientHeight: opts.clientHeight,
    fromHandleOrHeader: false,
    dy: opts.dy,
  });
  return intent === "sheet" ? "drag" : "yield";
}