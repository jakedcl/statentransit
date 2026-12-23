import type { CDPSession, Page } from "@playwright/test";

async function touchSession(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}

/**
 * Real touch sequence via CDP (triggers browser touch scroll + pointercancel behavior).
 */
export async function cdpTouchSwipe(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  opts: { steps?: number; delayMs?: number } = {},
) {
  const steps = opts.steps ?? 12;
  const delayMs = opts.delayMs ?? 24;
  const cdp = await touchSession(page);
  // Keep the flick velocity independent of CDP round-trip latency under load.
  // Chromium still performs hit testing, gesture recognition and inertial scrolling.
  let timestamp = Date.now() / 1000;
  const emit = async (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    points: { x: number; y: number }[],
  ) => {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      timestamp,
      touchPoints: points.map((p) => ({
        x: Math.round(p.x),
        y: Math.round(p.y),
      })),
    });
    timestamp += delayMs / 1000;
  };
  await emit("touchStart", [{ x: fromX, y: fromY }]);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await emit("touchMove", [
      {
        x: fromX + (toX - fromX) * t,
        y: fromY + (toY - fromY) * t,
      },
    ]);
    if (delayMs > 0) await page.waitForTimeout(delayMs);
  }
  await emit("touchEnd", []);
}

/** Fast flick via CDP for inertial scroll checks. */
export async function cdpTouchFlick(
  page: Page,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
) {
  await cdpTouchSwipe(page, fromX, fromY, toX, toY, { steps: 6, delayMs: 8 });
}