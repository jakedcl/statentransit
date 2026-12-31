/**
 * Moves the bottom sheet without layout.
 *
 * At rest the sheet is a plain box: `height` is the snap height, `transform` is none (menus
 * inside it use `position: fixed`, which a transform would re-anchor) and `--sheet-h` tells the
 * map chrome where its top edge is. While a finger or a spring moves it, the box is laid out
 * once at its tallest and only `transform` changes, on the sheet and on the chrome that rides
 * on it. `--sheet-h` keeps its old value until the sheet lands: changing it restyles the whole
 * shell, including every bus marker.
 */

/** Map chrome that sits on the sheet's top edge. */
const RIDER_SELECTOR = [
  ".map-filter-bar",
  ".shell-map__status:not(.shell-map__status--in-sheet)",
  ".maplibregl-ctrl-bottom-right",
  ".maplibregl-ctrl-bottom-left",
].join(",");

/** Extra box below the fold so pulling past the top never shows a gap under the sheet. */
const OVERSHOOT_PX = 96;
const FRAME_MS = 1000 / 60;
const MAX_SPRING_MS = 900;
/** Roughly a UIKit sheet: quick, with a barely visible overshoot on a hard flick. */
const SPRING_RESPONSE_S = 0.34;
const SPRING_DAMPING = 0.9;

/**
 * Positions of a damped spring from `from` to `to`, one per frame, starting at `velocity`
 * (px/ms, same sign convention as the positions). The last entry is exactly `to`.
 */
export function springFrames(from: number, to: number, velocity: number): number[] {
  const omega = (2 * Math.PI) / SPRING_RESPONSE_S;
  const decay = SPRING_DAMPING * omega;
  const wd = omega * Math.sqrt(1 - SPRING_DAMPING * SPRING_DAMPING);
  const x0 = from - to;
  const v0 = velocity * 1000;
  const b = (v0 + decay * x0) / wd;
  const frames = [from];
  for (let ms = FRAME_MS; ms < MAX_SPRING_MS; ms += FRAME_MS) {
    const t = ms / 1000;
    const envelope = Math.exp(-decay * t);
    if (envelope * (Math.abs(x0) + Math.abs(b)) < 0.5) break;
    frames.push(to + envelope * (x0 * Math.cos(wd * t) + b * Math.sin(wd * t)));
  }
  frames.push(to);
  return frames;
}

export type SheetMotion = {
  /** Height the sheet is at, or heading to. */
  target: () => number;
  /** Being dragged or springing. */
  isMoving: () => boolean;
  /** Take hold of the sheet wherever it is, mid-spring included. Returns its visible height. */
  grab: () => number;
  /** Follow the finger. */
  drag: (height: number) => void;
  /** Spring to a height and come to rest there. */
  settle: (height: number, velocity: number) => void;
  /** Go straight to a height. */
  rest: (height: number) => void;
};

export function createSheetMotion(sheet: HTMLElement, shell: HTMLElement): SheetMotion {
  let restHeight = 0;
  let targetHeight = 0;
  let boxHeight = 0;
  let current = 0;
  let moving = false;
  let riders: HTMLElement[] = [];
  let animations: Animation[] = [];

  const sheetTransform = (h: number) => `translate3d(0, ${boxHeight - h}px, 0)`;
  const riderTransform = (h: number) => `translate3d(0, ${restHeight - h}px, 0)`;

  const setTarget = (h: number) => {
    targetHeight = h;
    // Read by map-viewport.ts, so the camera frames for where the sheet will be.
    sheet.dataset.targetHeight = String(Math.round(h));
  };

  const stopAnimations = () => {
    for (const a of animations) {
      a.onfinish = null;
      a.cancel();
    }
    animations = [];
  };

  const begin = () => {
    if (moving) return;
    moving = true;
    boxHeight = shell.clientHeight + OVERSHOOT_PX;
    shell.dataset.sheetMoving = "";
    sheet.style.height = `${boxHeight}px`;
    riders = [...shell.querySelectorAll<HTMLElement>(RIDER_SELECTOR)];
  };

  const place = (h: number) => {
    current = h;
    sheet.style.transform = sheetTransform(h);
    for (const el of riders) el.style.transform = riderTransform(h);
  };

  const rest = (h: number) => {
    stopAnimations();
    delete sheet.dataset.dragging;
    moving = false;
    current = restHeight = h;
    setTarget(h);
    sheet.style.transform = "";
    sheet.style.height = `${h}px`;
    for (const el of riders) el.style.transform = "";
    riders = [];
    shell.style.setProperty("--sheet-h", `${Math.round(h)}px`);
    delete shell.dataset.sheetMoving;
  };

  const grab = () => {
    if (animations.length) {
      // Where the compositor has it right now, not where the spring was going.
      current = shell.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top;
      stopAnimations();
      place(current);
    }
    return current;
  };

  return {
    target: () => targetHeight,
    isMoving: () => moving,
    grab,
    drag(h) {
      if (!("dragging" in sheet.dataset)) sheet.dataset.dragging = "";
      begin();
      place(h);
    },
    settle(h, velocity) {
      delete sheet.dataset.dragging;
      grab();
      setTarget(h);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced || typeof sheet.animate !== "function" || Math.abs(h - current) < 0.5) {
        rest(h);
        return;
      }
      begin();
      const frames = springFrames(current, h, velocity);
      const timing = { duration: (frames.length - 1) * FRAME_MS, easing: "linear" };
      place(h);
      // Keyframes, not a rAF loop: the browser plays them off the main thread, so the sheet
      // stays smooth while the new view renders or the map repaints.
      animations = [
        sheet.animate(frames.map((f) => ({ transform: sheetTransform(f) })), timing),
        ...riders.map((el) =>
          el.animate(frames.map((f) => ({ transform: riderTransform(f) })), timing),
        ),
      ];
      animations[0].onfinish = () => rest(h);
    },
    rest,
  };
}
