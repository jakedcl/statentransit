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

export async function waitForMapSettled(
  page: Page,
  timeout = 20_000,
): Promise<void> {
  await page.waitForFunction(
    () => {
      const m = (document.querySelector(".network-map-host") as MapHost)
        ?.__maplibreMap;
      return Boolean(m?.loaded() && !m.isMoving());
    },
    undefined,
    { timeout },
  );
}