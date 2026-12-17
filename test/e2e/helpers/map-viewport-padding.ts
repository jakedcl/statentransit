import type { Page } from "@playwright/test";

type MapHost = HTMLElement & {
  __maplibreMap?: import("maplibre-gl").Map;
  __readMapPadding?: () => { top: number; right: number; bottom: number; left: number };
};

export async function readE2eMapPadding(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector(".network-map-host") as MapHost | null;
    return (
      host?.__readMapPadding?.() ?? { top: 0, right: 0, bottom: 0, left: 0 }
    );
  });
}

/** Wait until mobile sheet + attribution insets are reflected in map padding. */
export async function waitE2eMapPaddingReady(page: Page) {
  await page.waitForFunction(
    () => {
      const host = document.querySelector(".network-map-host") as MapHost | null;
      const pad = host?.__readMapPadding?.();
      if (!pad) return false;
      if (window.innerWidth >= 1024) {
        const hostLeft =
          document.querySelector(".network-map-host")?.getBoundingClientRect().left ?? 0;
        return hostLeft >= 380 && pad.left >= 20;
      }
      return pad.bottom >= 350;
    },
    undefined,
    { timeout: 60_000 },
  );
}

export async function jumpToWithMapPadding(
  page: Page,
  at: { lat: number; lon: number },
  zoom: number,
) {
  const padding = await readE2eMapPadding(page);
  await page.evaluate(
    ({ lat, lon, zoom: z, padding: p }) => {
      const host = document.querySelector(".network-map-host") as MapHost;
      const map = host?.__maplibreMap;
      if (!map) return;
      map.setPadding(p);
      map.jumpTo({ center: [lon, lat], zoom: z, duration: 0 });
    },
    { ...at, zoom, padding },
  );
}