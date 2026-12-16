import type { Page } from "@playwright/test";

type MapHost = HTMLElement & { __maplibreMap?: import("maplibre-gl").Map };

/**
 * Click the map at lng/lat. Uses the MapLibre canvas so sheet/filter overlays cannot steal hits.
 */
export async function fireMapClickAt(
  page: Page,
  at: { lat: number; lon: number },
): Promise<void> {
  const ok = await page.evaluate(({ lat, lon }) => {
    const map = (document.querySelector(".network-map-host") as MapHost | null)?.__maplibreMap;
    if (!map) throw new Error("map missing");
    const pt = map.project([lon, lat]);
    const canvas = map.getCanvas();
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + pt.x;
    const clientY = rect.top + pt.y;
  const mk = (type: string) =>
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX,
        clientY,
        view: window,
      });
    for (const type of ["mousedown", "mouseup", "click"]) {
      canvas.dispatchEvent(mk(type));
    }
    return true;
  }, at);
  if (!ok) throw new Error("map click failed");
}

/** Click the map at container pixel coords (from `map.project`). */
export async function clickMapHostAt(
  page: Page,
  point: { x: number; y: number },
): Promise<void> {
  await page.evaluate(({ x, y }) => {
    const map = (document.querySelector(".network-map-host") as MapHost | null)?.__maplibreMap;
    if (!map) throw new Error("map missing");
    const canvas = map.getCanvas();
    const rect = canvas.getBoundingClientRect();
    const clientX = rect.left + x;
    const clientY = rect.top + y;
    const mk = (type: string) =>
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX,
        clientY,
        view: window,
      });
    for (const type of ["mousedown", "mouseup", "click"]) {
      canvas.dispatchEvent(mk(type));
    }
  }, point);
}