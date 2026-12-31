import type { RefObject } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { claimHistoryVisit } from "./history-visit";

/**
 * Motion that CSS can't trigger on its own (a tap, a page change, a new number). Timings mirror
 * the `--dur-*` / `--ease-*` tokens. Nothing here leaves a transform behind: menus inside the
 * sheet use `position: fixed`, which a leftover transform would re-anchor.
 */
const EASE_OUT = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const EASE_SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";
const PAGE_MS = 260;
const SWAP_MS = 220;
const EXIT_MS = 140;
const PAGE_SHIFT_PX = 28;
const STAGGER_MS = 40;
/** Rows past this one start together; nobody waits for a long list. */
const STAGGER_MAX = 5;

export function reduceMotionPreferred(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function play(
  el: Element | null | undefined,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
): Animation | null {
  if (!el || typeof el.animate !== "function" || reduceMotionPreferred()) return null;
  return el.animate(frames, options);
}

function slideFrom(el: Element | null | undefined, x: number, y: number, duration: number) {
  return play(
    el,
    [{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }],
    { duration, easing: EASE_OUT },
  );
}

/** A star turned on, or a bus picked on the map. */
export function pop(el: Element | null | undefined): void {
  play(
    el,
    [{ transform: "scale(0.7)" }, { transform: "scale(1.18)", offset: 0.55 }, { transform: "none" }],
    { duration: 320, easing: "ease-out" },
  );
}

/** Turn an icon once, so a tap answers even when the work behind it is instant. */
export function spin(el: Element | null | undefined, degrees: number): void {
  play(el, [{ transform: "none" }, { transform: `rotate(${degrees}deg)` }], {
    duration: 420,
    easing: EASE_OUT,
  });
}

/** Two fields trading places: each one arrives from where the other was. */
export function tradePlaces(upper: Element | null, lower: Element | null): void {
  if (!upper || !lower) return;
  const gap = lower.getBoundingClientRect().top - upper.getBoundingClientRect().top;
  slideFrom(upper, 0, gap, SWAP_MS);
  slideFrom(lower, 0, -gap, SWAP_MS);
}

/** Small push in the direction something now points. */
export function nudge(el: Element | null | undefined, x: number): void {
  play(el, [{ transform: `translateX(${-x}px)` }, { transform: "none" }], {
    duration: 280,
    easing: EASE_SPRING,
  });
}

/**
 * Pages in the sheet move like a native stack: deeper pages come in from the right, Back and
 * Home from the left. The blue header stays put; only the page under it moves.
 */
export function usePageMotion(path: string): void {
  const lastVisit = useRef<number | null>(null);
  useLayoutEffect(() => {
    const { visit } = claimHistoryVisit();
    const previous = lastVisit.current;
    lastVisit.current = visit;
    if (previous === null) return;
    const back = path === "/" || visit < previous;
    const content = document.getElementById("main");
    const page = content?.querySelector(".arrivals-panel-body") ?? content?.firstElementChild;
    const animation = slideFrom(page, back ? -PAGE_SHIFT_PX : PAGE_SHIFT_PX, 0, PAGE_MS);
    return () => animation?.cancel();
  }, [path]);
}

/** Slide `ref` in when `key` changes (not on mount). */
export function useSlideOnChange(
  ref: RefObject<Element | null>,
  key: string | number,
  shift: { x?: number; y?: number },
): void {
  const last = useRef(key);
  useLayoutEffect(() => {
    if (last.current === key) return;
    last.current = key;
    const animation = slideFrom(ref.current, shift.x ?? 0, shift.y ?? 0, SWAP_MS);
    return () => animation?.cancel();
  }, [key]);
}

/**
 * Rows that were not in the list before fade in one after another. Rows already there never
 * replay, even when a refresh re-sorts them. Rows present when the page opens move with the page.
 */
export function useNewRowMotion(ref: RefObject<HTMLElement | null>, ids: readonly string[]): void {
  const seen = useRef<Set<string> | null>(null);
  const key = ids.join(",");
  useLayoutEffect(() => {
    const known = seen.current;
    seen.current = new Set(ids);
    if (!known) return;
    const rows = ref.current?.children;
    if (!rows) return;
    let order = 0;
    ids.forEach((id, index) => {
      if (known.has(id)) return;
      const step = Math.min(order, STAGGER_MAX);
      order += 1;
      // The first card takes the exact place of its skeleton, so it only fades.
      const rise = index === 0 ? "none" : "translateY(10px)";
      play(rows[index], [{ opacity: 0, transform: rise }, { opacity: 1, transform: "none" }], {
        duration: PAGE_MS,
        delay: step * STAGGER_MS,
        easing: EASE_OUT,
        fill: "backwards",
      });
    });
  }, [key]);
}

/**
 * Keeps something on screen for a moment after it closes, so it can leave instead of vanishing.
 * While `closing`, render it `inert`; opening again during that time just brings it back.
 */
export function useLingering<T>(value: T | null): { shown: T | null; closing: boolean } {
  const last = useRef<T | null>(value);
  if (value !== null) last.current = value;
  const [gone, setGone] = useState(value === null);
  const open = value !== null;
  useLayoutEffect(() => {
    if (open) {
      setGone(false);
      return;
    }
    if (reduceMotionPreferred()) {
      setGone(true);
      return;
    }
    const timer = window.setTimeout(() => setGone(true), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (open) return { shown: value, closing: false };
  return gone ? { shown: null, closing: false } : { shown: last.current, closing: true };
}
