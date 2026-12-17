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
  dragIntentAfterThreshold,
  isInteractiveSheetTarget,
  rubberBandHeight,
  SHEET_SNAPS,
  snapFromRelease,
  type SheetSnap,
} from "./sheet-drag-logic";
import { useScene } from "./scene";

export type { SheetSnap };
export const SHEET_PEEK_PX = 120;
export const DESKTOP_QUERY = "(min-width: 1024px)";
export const DESKTOP_PANEL_PX = 400;
const DRAG_START_PX = 10;
const FLING_MS = 200;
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
    half: Math.round(viewportH * 0.45),
    full: Math.round(viewportH * 0.92),
  };
}

export function SheetProvider({ children }: { children: ComponentChildren }) {
  const [snap, setSnapState] = useState<SheetSnap>("half");
  const desktop = useDesktop();
  const viewportH = useViewportHeight();
  const [scrollAtHalf, setScrollAtHalf] = useState(false);
  const setSnap = useCallback((next: SheetSnap) => {
    setSnapState(next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("statentransit:sheet-snap"));
    }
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
  useEffect(() => {
    setScrollAtHalf(true);
    return () => setScrollAtHalf(false);
  }, [setScrollAtHalf]);
}

type DragMode = "sheet" | "scroll";

type DragState = {
  pointerId: number;
  startY: number;
  startH: number;
  startScrollTop: number;
  active: boolean;
  mode: DragMode | null;
  fromHandleOrHeader: boolean;
  samples: { t: number; y: number }[];
  lastY: number;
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
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const viewportH = useViewportHeight();
  const heights = snapHeights(viewportH);
  const heightsRef = useRef(heights);
  heightsRef.current = heights;
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const scrollAtHalfRef = useRef(scrollAtHalf);
  scrollAtHalfRef.current = scrollAtHalf;

  const setShellVar = useCallback((px: number) => {
    const shell = sheetRef.current?.closest<HTMLElement>(".shell");
    shell?.style.setProperty("--sheet-h", `${Math.round(px)}px`);
  }, []);

  useLayoutEffect(() => {
    setShellVar(height);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("statentransit:sheet-snap"));
    }
  }, [height, setShellVar]);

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

  const applyDragHeight = (px: number) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.height = `${px}px`;
    setShellVar(px);
  };

  const contentScrollMetrics = () => {
    const el = contentRef.current;
    if (!el) return { scrollTop: 0, scrollHeight: 0, clientHeight: 0 };
    return {
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    };
  };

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
    const hadDrag = drag.active;
    if (!hadDrag) return;

    setDragging(false);
    if (drag.mode === "scroll") {
      return;
    }

    suppressClicks();

    const h = heightsRef.current;
    const current = el ? el.getBoundingClientRect().height : drag.startH;
    const now = performance.now();
    const recent = drag.samples.filter((s) => now - s.t <= FLING_MS);
    let velocity = 0;
    if (recent.length >= 2) {
      const a = recent[0];
      const b = recent[recent.length - 1];
      if (b.t > a.t) velocity = (a.y - b.y) / (b.t - a.t);
    }
    const target = snapFromRelease(current, velocity, h);
    const clamped = h[target];
    if (el) {
      el.classList.remove("sheet--dragging");
      void el.offsetHeight;
      el.style.height = `${clamped}px`;
    }
    setShellVar(clamped);
    setSnap(target);
  };

  const beginPointerDrag = (
    e: PointerEvent,
    source: { handleOrHeader: boolean },
  ) => {
    if (desktop || layersOpenRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!source.handleOrHeader && isInteractiveSheetTarget(e.target)) return;

    const el = sheetRef.current;
    const content = contentRef.current;
    if (!el) return;

    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: el.getBoundingClientRect().height,
      startScrollTop: content?.scrollTop ?? 0,
      active: false,
      mode: null,
      fromHandleOrHeader: source.handleOrHeader,
      samples: [{ t: performance.now(), y: e.clientY }],
      lastY: e.clientY,
    };
    if (source.handleOrHeader) {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* pointer already released */
      }
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as Element).closest?.(".sheet__handle")) return;
    const header = (e.target as Element).closest?.(".sheet__header");
    if (header && (e.target as Element).closest("button, a, [role='button']")) return;
    beginPointerDrag(e, {
      handleOrHeader: Boolean(header),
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
      if (Math.abs(dy) < DRAG_START_PX) return;

      const metrics = contentScrollMetrics();
      drag.mode = dragIntentAfterThreshold({
        snap: snapRef.current,
        scrollAtHalf: scrollAtHalfRef.current,
        scrollTop: metrics.scrollTop,
        scrollHeight: metrics.scrollHeight,
        clientHeight: metrics.clientHeight,
        fromHandleOrHeader: drag.fromHandleOrHeader,
        dy,
      });
      drag.active = true;
      setDragging(true);
      if (drag.mode === "sheet") {
        sheetRef.current?.classList.add("sheet--dragging");
      }
      if (!drag.fromHandleOrHeader) {
        try {
          sheetRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* gone */
        }
      }
    }

    const content = contentRef.current;
    const stepDy = e.clientY - drag.lastY;
    drag.lastY = e.clientY;
    drag.samples.push({ t: performance.now(), y: e.clientY });
    if (drag.samples.length > 10) drag.samples.shift();

    if (drag.mode === "scroll" && content) {
      const maxScroll = Math.max(0, content.scrollHeight - content.clientHeight);
      const next = Math.min(maxScroll, Math.max(0, content.scrollTop - stepDy));
      content.scrollTop = next;
      const metrics = contentScrollMetrics();
      if (metrics.scrollTop <= 0 && e.clientY - drag.startY > DRAG_START_PX) {
        drag.mode = "sheet";
        drag.startH = sheetRef.current?.getBoundingClientRect().height ?? drag.startH;
        drag.startY = e.clientY;
        sheetRef.current?.classList.add("sheet--dragging");
      }
    }

    if (drag.mode === "sheet") {
      const h = heightsRef.current;
      const raw = drag.startH - (e.clientY - drag.startY);
      const next = rubberBandHeight(raw, h.peek, h.full);
      applyDragHeight(next);
    }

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

  const scrollable =
    !desktop && (snap === "full" || (snap === "half" && scrollAtHalf));

  return (
    <section
      ref={sheetRef}
      class={`sheet sheet--${desktop ? "desktop" : snap}${dragging ? " sheet--dragging" : ""}${layersOpen ? " sheet--layers-locked" : ""}`}
      aria-label="Transit details"
      style={desktop ? undefined : { height: `${height}px` }}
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