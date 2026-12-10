import { expect, type Page } from "@playwright/test";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/** True when MapLibre loaded network line geometry (safe for hit-testing in Chromium). */
export async function waitForNetworkMapLines(
  page: Page,
  timeout = 45_000,
): Promise<void> {
  const host = page.locator(".network-map-host");
  await expect(host).toHaveAttribute("data-map-lines", "maplibre", { timeout });
  await page.waitForFunction(
    () => {
      const m = (document.querySelector(".network-map-host") as MapHost)
        ?.__maplibreMap;
      if (!m?.loaded()) return false;
      return (m.querySourceFeatures("network-lines").length ?? 0) > 0;
    },
    undefined,
    { timeout },
  );
}

const MAP_SETTLE_QUIET_MS = 2_500;

/**
 * Wait until the map finished its latest camera change. Headless Chromium sometimes
 * never clears isMoving() while tiles stream in; after a quiet window we proceed.
 */
export async function waitForMapSettled(
  page: Page,
  timeout = 20_000,
): Promise<void> {
  await page.waitForFunction(
    ({ quietMs, timeoutMs }) =>
      new Promise<boolean>((resolve) => {
        const m = (document.querySelector(".network-map-host") as MapHost)
          ?.__maplibreMap;
        if (!m?.loaded()) {
          resolve(false);
          return;
        }
        if (!m.isMoving()) {
          resolve(true);
          return;
        }

        let finished = false;
        const finish = (ok: boolean) => {
          if (finished) return;
          finished = true;
          resolve(ok);
        };

        const deadline = Date.now() + timeoutMs;
        const remaining = Math.max(0, deadline - Date.now());
        const quiet = Math.min(quietMs, remaining);
        const quietTimer = window.setTimeout(() => finish(true), quiet);

        const tryStill = () => {
          if (!m.isMoving()) {
            window.clearTimeout(quietTimer);
            finish(true);
          }
        };
        m.once("moveend", tryStill);
        m.once("idle", tryStill);
      }),
    {
      quietMs: MAP_SETTLE_QUIET_MS,
      timeoutMs: timeout,
    },
    { timeout: timeout + 5_000, polling: 200 },
  );
}