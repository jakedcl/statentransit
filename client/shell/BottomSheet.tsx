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

export type SheetSnap = "peek" | "half" | "full";

export const SHEET_PEEK_PX = 120;
export const DESKTOP_QUERY = "(min-width: 1024px)";
export const DESKTOP_PANEL_PX = 400;
const SNAPS: SheetSnap[] = ["peek", "half", "full"];
const DRAG_START_PX = 8;
const FLING_MS = 180;

export type SheetApi = {
  snap: SheetSnap;
  setSnap: (snap: SheetSnap) => void;
  /** True at >=1024px: the sheet is a static 400px sidebar and snaps do nothing. */
  desktop: boolean;
  /** Settled sheet height in px (0 on desktop). Mirrors the `--sheet-h` CSS var. */
  height: number;
  /** True while a view asked for its content to scroll at half height (see useSheetScrollAtHalf). */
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
  const setSnap = useCallback((next: SheetSnap) => setSnapState(next), []);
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

/**
 * For views: ask for a snap when the view mounts (and again if `snap` changes).
 * Does not restore the previous snap on unmount. Pass null to leave it alone.
 *
 *   useSheetSnap("full");   // plan view while typing
 */
export function useSheetSnap(snap: SheetSnap | null): void {
  const { setSnap } = useSheet();
  useEffect(() => {
    if (snap) setSnap(snap);
  }, [snap, setSnap]);
}

/**
 * For views with a long list (the route timeline): let the content scroll at half height
 * instead of the default "drag the content up to open the sheet". Cleared on unmount.
 */
export function useSheetScrollAtHalf(): void {
  const { setScrollAtHalf } = useSheet();
  useEffect(() => {
    setScrollAtHalf(true);
    return () => setScrollAtHalf(false);
  }, [setScrollAtHalf]);
}

function nearestSnap(
  projected: number,
  heights: Record<SheetSnap, number>,
): SheetSnap {
  let best: SheetSnap = "half";
  let bestD = Infinity;
  for (const s of SNAPS) {
    const d = Math.abs(heights[s] - projected);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

type DragState = {
  pointerId: number;
  startY: number;
  startH: number;
  active: boolean;
  samples: { t: number; y: number }[];
  source: "handle" | "content";
};

/**
 * Bottom sheet (peek / half / full) on phones, static 400px sidebar at >=1024px.
 * Renders `children` in a content area that scrolls at full (and at half when a view opts in).
 */
export function BottomSheet({
  children,
  header,
}: {
  children: ComponentChildren;
  /** Rendered above the content, below the drag handle (e.g. the back arrow row). */
  header?: ComponentChildren;
}) {
  const { snap, setSnap, desktop, height, scrollAtHalf } = useSheet();
  const sheetRef = useRef<HTMLElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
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

  // Settled height -> CSS var (layout effect so map padding reads the new value).
  useLayoutEffect(() => {
    setShellVar(height);
  }, [height, setShellVar]);

  const cycle = useCallback(() => {
    const idx = SNAPS.indexOf(snapRef.current);
    setSnap(SNAPS[(idx + 1) % SNAPS.length]);
  }, [setSnap]);

  const applyDragHeight = (px: number) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.height = `${px}px`;
    setShellVar(px);
  };

  const finishDrag = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const el = sheetRef.current;
    if (!drag.active) return;
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    setDragging(false);
    const h = heightsRef.current;
    const current = el ? el.getBoundingClientRect().height : drag.startH;
    const now = performance.now();
    const recent = drag.samples.filter((s) => now - s.t <= FLING_MS);
    let velocity = 0; // px/ms, positive = moving up
    if (recent.length >= 2) {
      const a = recent[0];
      const b = recent[recent.length - 1];
      if (b.t > a.t) velocity = (a.y - b.y) / (b.t - a.t);
    }
    const target = nearestSnap(current + velocity * 220, h);
    if (el) {
      // Re-enable the height transition, then animate from the dragged height to the snap.
      el.classList.remove("sheet--dragging");
      void el.offsetHeight;
      el.style.height = `${h[target]}px`;
    }
    setShellVar(h[target]);
    setSnap(target);
  };

  const onPointerDown = (source: "handle" | "content") => (e: PointerEvent) => {
    if (desktop) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (source === "content" && snapRef.current === "full") return;
    if (source === "content" && snapRef.current === "half" && scrollAtHalfRef.current) return;
    const el = sheetRef.current;
    if (!el) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: el.getBoundingClientRect().height,
      active: false,
      samples: [{ t: performance.now(), y: e.clientY }],
      source,
    };
    if (source === "handle") {
      // The sheet moves under the pointer; keep receiving its events.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (!drag.active) {
      if (Math.abs(dy) < DRAG_START_PX) return;
      drag.active = true;
      setDragging(true);
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    }
    const h = heightsRef.current;
    const next = Math.min(h.full, Math.max(h.peek, drag.startH - dy));
    applyDragHeight(next);
    drag.samples.push({ t: performance.now(), y: e.clientY });
    if (drag.samples.length > 8) drag.samples.shift();
    if (e.cancelable) e.preventDefault();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      const idx = SNAPS.indexOf(snap);
      setSnap(SNAPS[Math.min(SNAPS.length - 1, idx + 1)]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const idx = SNAPS.indexOf(snap);
      setSnap(SNAPS[Math.max(0, idx - 1)]);
    }
  };

  const onClickCapture = (e: MouseEvent) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const scrollable = desktop || snap === "full" || (snap === "half" && scrollAtHalf);

  return (
    <section
      ref={sheetRef}
      class={`sheet sheet--${desktop ? "desktop" : snap}${dragging ? " sheet--dragging" : ""}`}
      aria-label="Transit details"
      style={desktop ? undefined : { height: `${height}px` }}
      data-snap={desktop ? "sidebar" : snap}
      onClickCapture={onClickCapture}
    >
      {desktop ? null : (
        <button
          type="button"
          class="sheet__handle"
          aria-label={`Resize panel, now ${snap}`}
          onClick={cycle}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown("handle")}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <span class="sheet__grabber" aria-hidden="true" />
        </button>
      )}
      {header ? <div class="sheet__header">{header}</div> : null}
      <main
        id="main"
        class={`sheet__content${scrollable ? " sheet__content--scroll" : ""}`}
        onPointerDown={onPointerDown("content")}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {children}
      </main>
    </section>
  );
}


/**
 * Phones, sheet at full: the sliver of map still showing above the sheet becomes one big
 * "Show the map" target that drops the sheet to peek. Transparent; it leaves the right
 * gutter alone so the layers button and map controls stay tappable. Not rendered on desktop.
 */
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
