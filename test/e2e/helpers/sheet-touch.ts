import type { Page } from "@playwright/test";

/**
 * Emit touch-typed pointer events (mobile emulation + hasTouch) on a fake clock.
 * The sheet turns the last ~200 ms of movement into a fling velocity on release. Events fired
 * in one synchronous burst can share a real timestamp (the browser's timer is coarse) and real
 * timers stretch under CI load, so the result would depend on machine speed. Here
 * `performance.now()` advances exactly `stepMs` per event, so the velocity is the same every run.
 */
export async function touchSwipe(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  steps = 10,
  stepMs = 16,
  targetSelector?: string,
) {
  await page.evaluate(
    ({ fromX, fromY, toX, toY, steps, stepMs, targetSelector }) => {
      const target = targetSelector
        ? document.querySelector(targetSelector)
        : document.elementFromPoint(fromX, fromY);
      if (!target) {
        throw new Error(
          targetSelector ? `no element for ${targetSelector}` : "no target at drag start",
        );
      }
      let clock = performance.now();
      const originalNow = performance.now.bind(performance);
      performance.now = () => clock;
      try {
        const emit = (type: string, x: number, y: number) => {
          clock += stepMs;
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              pointerId: 1,
              pointerType: "touch",
              isPrimary: true,
              buttons: type === "pointerup" ? 0 : 1,
            }),
          );
        };
        emit("pointerdown", fromX, fromY);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          emit(
            "pointermove",
            fromX + (toX - fromX) * t,
            fromY + (toY - fromY) * t,
          );
        }
        emit("pointerup", toX, toY);
      } finally {
        performance.now = originalNow;
      }
    },
    { fromX, fromY, toX, toY, steps, stepMs, targetSelector },
  );
}