import type { ComponentChildren } from "preact";
import { createContext } from "preact";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import {
  isInteractiveSheetTarget,
  pointerShouldYieldToNativeScroll,
  releaseVelocity,
  rubberBandHeight,
  SHEET_DRAG_THRESHOLD_PX,
  SHEET_HANDLE_THRESHOLD_PX,
  SHEET_SNAPS,
  SHEET_SCROLL_TOUCH_ACTION,
  sheetContentScrollable,
  snapFromRelease,
  touchCollapsePhaseAfterThreshold,
  type SheetSnap,
} from "./sheet-drag-logic";
import { createSheetMotion, type SheetMotion } from "./sheet-motion";
import { useScene } from "./scene";

export type { SheetSnap };
export const SHEET_PEEK_PX = 120;
/** Phone middle snap: 51% of the viewport, about 50px taller than the old 45% on an 844px screen. */
export const SHEET_HALF_FRACTION = 0.51;
export const DESKTOP_QUERY = "(min-width: 1024px)";
export const DESKTOP_PANEL_PX = 400;
const CLICK_SUPPRESS_MS = 400;

export type SheetApi = {
  snap: SheetSnap;
  setSnap: (snap: SheetSnap) => void;
  desktop: boolean;
  height: number;
  scrollAtHalf: boolean;
  setScrollAtHalf: (on: boolean) => void;
};

const SheetContext = createContext<SheetApi | null>(null);

function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(DESKTOP_QUERY).matches : false,
  );
  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setDesktop(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function useViewportHeight(): number {
  const [h, setH] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 800));
  useEffect(() => {
    const onResize = () => setH(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return h;
}

export function snapHeights(viewportH: number): Record<SheetSnap, number> {
  return {
    peek: SHEET_PEEK_PX,
    half: Math.round(viewportH * SHEET_HALF_FRACTION),
    full: Math.round(viewportH * 0.92),
  };
}

export function SheetProvider({
  children,
  forceDesktop = false,
}: {
  children: ComponentChildren;
  forceDesktop?: boolean;
}) {
  const [snap, setSnapState] = useState<SheetSnap>("half");
  const detectedDesktop = useDesktop();
  const desktop = forceDesktop || detectedDesktop;
  const viewportH = useViewportHeight();
  const [scrollAtHalf, setScrollAtHalf] = useState(false);
  const setSnap = useCallback((next: SheetSnap) => {
    setSnapState(next);
  }, []);
  const height = desktop ? 0 : snapHeights(viewportH)[snap];
  const api = useMemo<SheetApi>(
    () => ({ snap, setSnap, desktop, height, scrollAtHalf, setScrollAtHalf }),
    [snap, setSnap, desktop, height, scrollAtHalf],
  );
  return <SheetContext.Provider value={api}>{children}</SheetContext.Provider>;
}

export function useSheet(): SheetApi {
  const ctx = useContext(SheetContext);
  if (!ctx) throw new Error("useSheet must be used inside <SheetProvider>");
  return ctx;
}

export function useSheetSnap(snap: SheetSnap | null): void {
  const { setSnap } = useSheet();
  useEffect(() => {
    if (snap) setSnap(snap);
  }, [snap, setSnap]);
}

/**
 * For map-picking modes (setting a custom location, or any later "tap the map" mode): on
 * mobile the sheet drops to its lowest snap while `active` so the map is free to tap, then
 * goes back to the snap it had before when the mode ends (confirm or cancel). Desktop has
 * a sidebar instead of a sheet, so nothing moves there.
 */
export function useSheetCollapsedWhile(active: boolean): void {
  const { snap, setSnap, desktop } = useSheet();
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const restoreRef = useRef<SheetSnap | null>(null);
  useEffect(() => {
    if (desktop) return;
    if (active) {
      if (restoreRef.current === null) restoreRef.current = snapRef.current;
      setSnap("peek");
      return;
    }
    if (restoreRef.current !== null) {
      setSnap(restoreRef.current);
      restoreRef.current = null;
    }
  }, [active, desktop, setSnap]);
}

export function useSheetScrollAtHalf(): void {
  const { setScrollAtHalf } = useSheet();
  useLayoutEffect(() => {
    setScrollAtHalf(true);
    return () => setScrollAtHalf(false);
  }, [setScrollAtHalf]);
}

type DragState = {
  pointerId: number;
  startY: number;
  startH: number;
  active: boolean;
  /** The press landed while the sheet was still springing. */
  caught: boolean;
  fromHandleOrHeader: boolean;
  samples: { t: number; y: number }[];
};

type TouchCollapseState = {
  identifier: number;
  startY: number;
  startScrollTop: number;
  startH: number;
  phase: "pending" | "collapse" | "yield";
  samples: { t: number; y: number }[];
};

export function BottomSheet({
  children,
  header,
}: {
  children: ComponentChildren;
  header?: ComponentChildren;
}) {
  const { snap, setSnap, desktop, height, scrollAtHalf } = useSheet();
  const { layersOpen } = useScene();
  const layersOpenRef = useRef(layersOpen);
  layersOpenRef.current = layersOpen;
  const sheetRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const touchCollapseRef = useRef<TouchCollapseState | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const motionRef = useRef<SheetMotion | null>(null);
  const laidOutSnapRef = useRef<SheetSnap | null>(null);
  const viewportH = useViewportHeight();
  const heights = snapHeights(viewportH);
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const scrollAtHalfRef = useRef(scrollAtHalf);
  scrollAtHalfRef.current = scrollAtHalf;

  // Outside a drag the sheet follows `snap`: spring on a snap change, jump on a resize.
  useLayoutEffect(() => {
    const el = sheetRef.current;
    const shell = el?.closest<HTMLElement>(".shell");
    if (!el || !shell) return;
    if (desktop) {
      motionRef.current?.rest(0);
      motionRef.current = null;
      laidOutSnapRef.current = null;
      shell.style.setProperty("--sheet-h", "0px");
      return;
    }
    const motion = (motionRef.current ??= createSheetMotion(el, shell));
    const snapChanged = laidOutSnapRef.current !== null && laidOutSnapRef.current !== snap;
    laidOutSnapRef.current = snap;
    if (!snapChanged) motion.rest(height);
    else if (motion.target() !== height) motion.settle(height, 0);
    window.dispatchEvent(new CustomEvent("statentransit:sheet-snap"));
  }, [desktop, height, snap]);

  const suppressClicks = useCallback(() => {
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, CLICK_SUPPRESS_MS);
  }, []);

  const cycle = useCallback(() => {
    const idx = SHEET_SNAPS.indexOf(snapRef.current);
    setSnap(SHEET_SNAPS[(idx + 1) % SHEET_SNAPS.length]);
  }, [setSnap]);

  const contentScrollMetrics = () => {
    const el = contentRef.current;
    if (!el) return { scrollTop: 0, scrollHeight: 0, clientHeight: 0 };
    return {
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    };
  };

  const releaseSheet = useCallback(
    (samples: { t: number; y: number }[]) => {
      const motion = motionRef.current;
      if (!motion) return;
      suppressClicks();
      const h = heightsRef.current;
      const velocity = releaseVelocity(samples, performance.now());
      const target = snapFromRelease(motion.grab(), velocity, h);
      motion.settle(h[target], velocity);
      setSnap(target);
    },
    [setSnap, suppressClicks],
  );

  const finishDrag = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const el = sheetRef.current;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      try {
        el?.releasePointerCapture(e.pointerId);
      } catch {
        /* gone */
      }
    }
    if (drag.active) releaseSheet(drag.samples);
    // Caught mid-spring and let go without dragging: carry on to where it was headed.
    else if (drag.caught) motionRef.current?.settle(heightsRef.current[snapRef.current], 0);
  };

  const beginPointerDrag = (
    e: PointerEvent,
    source: { handleOrHeader: boolean },
  ) => {
    if (desktop || layersOpenRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!source.handleOrHeader && isInteractiveSheetTarget(e.target)) return;

    const motion = motionRef.current;
    if (!motion) return;
    const caught = motion.isMoving();

    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: motion.grab(),
      active: false,
      caught,
      fromHandleOrHeader: source.handleOrHeader,
      samples: [{ t: performance.now(), y: e.clientY }],
    };
    if (source.handleOrHeader && !(e.target as Element).closest("[data-sheet-header]")) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* pointer already released */
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    // The click to swallow belongs to the last gesture; a new press is a real tap.
    suppressClickRef.current = false;
    if ((e.target as Element).closest?.(".sheet__handle")) return;
    const header = (e.target as Element).closest?.(".sheet__header");
    if (header && (e.target as Element).closest("button, a, [role='button']")) return;
    const pinnedHeader = (e.target as Element).closest?.("[data-sheet-header]");
    const inContent = (e.target as Element).closest?.(".sheet__content");
    const scrollableNow = sheetContentScrollable(
      snapRef.current,
      scrollAtHalfRef.current,
    );
    if (
      e.pointerType === "touch" &&
      scrollableNow &&
      inContent &&
      !header && !pinnedHeader
    ) {
      return;
    }
    beginPointerDrag(e, {
      handleOrHeader: Boolean(header || pinnedHeader),
    });
  };

  const onHandlePointerDown = (e: PointerEvent) => {
    beginPointerDrag(e, { handleOrHeader: true });
  };

  const onPointerMove = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      const threshold = drag.fromHandleOrHeader
        ? SHEET_HANDLE_THRESHOLD_PX
        : SHEET_DRAG_THRESHOLD_PX;
      if (Math.abs(dy) < threshold) return;

      const metrics = contentScrollMetrics();
      if (
        pointerShouldYieldToNativeScroll({
          snap: snapRef.current,
          scrollAtHalf: scrollAtHalfRef.current,
          scrollTop: metrics.scrollTop,
          scrollHeight: metrics.scrollHeight,
          clientHeight: metrics.clientHeight,
          fromHandleOrHeader: drag.fromHandleOrHeader,
          dy,
        })
      ) {
        dragRef.current = null;
        if (drag.caught) motionRef.current?.settle(heightsRef.current[snapRef.current], 0);
        return;
      }
      drag.active = true;
      // Start from here, not from the press, or the sheet jumps by the threshold.
      drag.startY = e.clientY;
      if (!drag.fromHandleOrHeader) {
        try {
          sheetRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* gone */
        }
      }
    }

    drag.samples.push({ t: performance.now(), y: e.clientY });
    if (drag.samples.length > 10) drag.samples.shift();

    const h = heightsRef.current;
    const raw = drag.startH - (e.clientY - drag.startY);
    const next = rubberBandHeight(raw, h.peek, h.full);
    motionRef.current?.drag(next);

    if (e.cancelable) e.preventDefault();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const idx = SHEET_SNAPS.indexOf(snap);
      setSnap(SHEET_SNAPS[Math.min(SHEET_SNAPS.length - 1, idx + 1)]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const idx = SHEET_SNAPS.indexOf(snap);
      setSnap(SHEET_SNAPS[Math.max(0, idx - 1)]);
    }
  };

  const onClickCapture = (e: MouseEvent) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const onHandleClick = () => {
    if (suppressClickRef.current) return;
    cycle();
  };

  const scrollable = !desktop && sheetContentScrollable(snap, scrollAtHalf);

  useEffect(() => {
    if (desktop || !scrollable) return;
    const el = contentRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (layersOpenRef.current) return;
      if (isInteractiveSheetTarget(e.target) || (e.target as Element).closest("[data-sheet-header]")) return;
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const motion = motionRef.current;
      if (!motion) return;
      touchCollapseRef.current = {
        identifier: touch.identifier,
        startY: touch.clientY,
        startScrollTop: el.scrollTop,
        startH: motion.target(),
        phase: "pending",
        samples: [{ t: performance.now(), y: touch.clientY }],
      };
    };

    const finishTouchCollapse = (touch: Touch) => {
      const state = touchCollapseRef.current;
      if (!state || state.identifier !== touch.identifier) return;
      const phase = state.phase;
      touchCollapseRef.current = null;
      if (phase !== "collapse") return;
      releaseSheet(state.samples);
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = touchCollapseRef.current;
      if (!state) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === state.identifier);
      if (!touch) return;
      if (state.phase === "yield") return;

      const dy = touch.clientY - state.startY;
      if (state.phase === "pending") {
        if (Math.abs(dy) < SHEET_DRAG_THRESHOLD_PX) return;
        const metrics = contentScrollMetrics();
        const phase = touchCollapsePhaseAfterThreshold({
          startScrollTop: state.startScrollTop,
          scrollTop: metrics.scrollTop,
          dy,
          snap: snapRef.current,
          scrollAtHalf: scrollAtHalfRef.current,
          scrollHeight: metrics.scrollHeight,
          clientHeight: metrics.clientHeight,
        });
        if (phase === "yield") {
          state.phase = "yield";
          return;
        }
        if (phase !== "collapse") return;
        state.phase = "collapse";
        state.startY = touch.clientY;
        state.startH = motionRef.current?.grab() ?? state.startH;
      }

      e.preventDefault();
      state.samples.push({ t: performance.now(), y: touch.clientY });
      if (state.samples.length > 10) state.samples.shift();

      const h = heightsRef.current;
      const raw = state.startH - (touch.clientY - state.startY);
      const next = rubberBandHeight(raw, h.peek, h.full);
      motionRef.current?.drag(next);
    };

    const onTouchEnd = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches)) {
        finishTouchCollapse(touch);
      }
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    // A blocking touchmove makes every scroll wait for the main thread. Only a pull that
    // starts at the top can move the sheet, so drop the listener once the list is scrolled.
    let atTop = false;
    const syncAtTop = () => {
      const next = el.scrollTop <= 0;
      if (next === atTop) return;
      atTop = next;
      if (next) el.addEventListener("touchmove", onTouchMove, { passive: false });
      else el.removeEventListener("touchmove", onTouchMove);
    };
    syncAtTop();
    el.addEventListener("scroll", syncAtTop, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("scroll", syncAtTop);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [releaseSheet, desktop, scrollable]);

  return (
    <section
      ref={sheetRef}
      class={`sheet sheet--${desktop ? "desktop" : snap}${layersOpen ? " sheet--layers-locked" : ""}`}
      aria-label="Transit details"
      data-snap={desktop ? "sidebar" : snap}
      onClickCapture={onClickCapture}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      {desktop ? null : (
        <button
          type="button"
          class="sheet__handle"
          aria-label={`Resize panel, now ${snap}`}
          onClick={onHandleClick}
          onKeyDown={onKeyDown}
          onPointerDown={onHandlePointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <span class="sheet__grabber" aria-hidden="true" />
        </button>
      )}
      {header ? <div class="sheet__header">{header}</div> : null}
      <main
        ref={contentRef}
        id="main"
        tabIndex={-1}
        class={`sheet__content${scrollable ? " sheet__content--scroll" : ""}`}
        style={
          scrollable && !desktop
            ? { touchAction: SHEET_SCROLL_TOUCH_ACTION }
            : undefined
        }
      >
        {children}
      </main>
    </section>
  );
}

export function MapStripHit() {
  const { snap, setSnap, desktop } = useSheet();
  if (desktop || snap !== "full") return null;
  return (
    <button
      type="button"
      class="map-strip-hit"
      aria-label="Show the map"
      onClick={() => setSnap("peek")}
    />
  );
}