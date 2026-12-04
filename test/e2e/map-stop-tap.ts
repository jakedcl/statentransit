import type { Page } from "@playwright/test";

/** Tap a stop cluster on the MapLibre stop layer at lat/lon. */
export async function tapMapStop(
  page: Page,
  lat: number,
  lon: number,
): Promise<void> {
  const map = page.getByRole("application", { name: "SIM express network map" });
  await map.waitFor({ state: "attached" });
  await page
    .locator(".network-map-host[data-map-lines='maplibre']")
    .waitFor({ state: "attached" });
  await page.locator(".network-map-host[data-map-init]").waitFor({
    state: "attached",
    timeout: 20_000,
  });

  const picked = await map.evaluate(
    (el, coords) => {
      const host = el as HTMLElement & {
        __tapStopAt?: (lat: number, lon: number) => boolean;
      };
      if (!host.__tapStopAt?.(coords.lat, coords.lon)) {
        return false;
      }
      return true;
    },
    { lat, lon },
  );
  if (!picked) throw new Error("stop pick failed");
}