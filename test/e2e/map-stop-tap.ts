import type { Page } from "@playwright/test";

/** Tap a stop cluster on the canvas stops layer at lat/lon. */
export async function tapMapStop(
  page: Page,
  lat: number,
  lon: number,
): Promise<void> {
  const map = page.getByRole("application", { name: "SIM express network map" });
  await map.waitFor();
  await page.waitForSelector(".leaflet-network-stops-canvas");

  await map.evaluate(
    (el, coords) => {
      const host = el as HTMLElement & {
        __leafletMap?: import("leaflet").Map;
      };
      const mapInstance = host.__leafletMap;
      if (!mapInstance) throw new Error("map not ready");
      mapInstance.setView([coords.lat, coords.lon], mapInstance.getZoom(), {
        animate: false,
      });
    },
    { lat, lon },
  );

  await map.evaluate(
    (el, coords) => {
      const host = el as HTMLElement & {
        __leafletMap?: import("leaflet").Map;
      };
      const mapInstance = host.__leafletMap;
      const canvas = document.querySelector(
        ".leaflet-network-stops-canvas",
      ) as HTMLCanvasElement | null;
      if (!mapInstance || !canvas) throw new Error("stops canvas not ready");
      const pt = mapInstance.latLngToContainerPoint([coords.lat, coords.lon]);
      const container = mapInstance.getContainer().getBoundingClientRect();
      canvas.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: container.left + pt.x,
          clientY: container.top + pt.y,
          button: 0,
        }),
      );
    },
    { lat, lon },
  );
}